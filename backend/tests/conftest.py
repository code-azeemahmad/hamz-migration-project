"""Pytest configuration with a disposable-database safety guard (WP14B DEF-WP14A-07).

Several suites run destructive operations (``alembic downgrade base``, bulk inserts). They
must never touch a developer's working database. Before any application module is imported
(settings and the SQLAlchemy engine are created at import time), this module:

1. Defaults ``DATABASE_URL`` to the dedicated local ``hamz_test`` database.
2. Refuses to run if ``DATABASE_URL`` or ``MIGRATION_DATABASE_URL`` points at a database whose
   name does not end in ``_test``, unless ``HAMZ_ALLOW_NON_TEST_DATABASE=1`` is set explicitly.

Create the local test database with ``backend/scripts/create_local_test_db.sh``.
"""

import os
from urllib.parse import urlsplit

import pytest

DEFAULT_TEST_DATABASE_URL = (
    "postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/hamz_test"
)
TEST_DB_SUFFIX = "_test"


def _database_name(url: str) -> str:
    return urlsplit(url).path.lstrip("/").split("?", 1)[0]


def _assert_disposable_databases() -> None:
    os.environ.setdefault("DATABASE_URL", DEFAULT_TEST_DATABASE_URL)
    if os.getenv("HAMZ_ALLOW_NON_TEST_DATABASE") == "1":
        return
    for var in ("DATABASE_URL", "MIGRATION_DATABASE_URL"):
        url = os.getenv(var)
        if url and not _database_name(url).endswith(TEST_DB_SUFFIX):
            pytest.exit(
                f"Refusing to run tests: {var} targets database '{_database_name(url)}', "
                f"which is not a disposable '*{TEST_DB_SUFFIX}' database. Tests may run "
                "'alembic downgrade base'. Point it at e.g. 'hamz_test' "
                "(see backend/scripts/create_local_test_db.sh).",
                returncode=2,
            )


_assert_disposable_databases()

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402


@pytest.fixture
def client() -> TestClient:
    app = create_app()
    return TestClient(app)
