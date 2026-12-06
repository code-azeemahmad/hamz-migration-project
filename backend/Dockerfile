# HAMZ Migration API and worker image (ODR-008: one image, two commands).
# Build stage installs dependencies into a virtualenv; the runtime stage has no
# compiler, no pip cache and runs as an unprivileged user. The root filesystem can be
# mounted read-only (see deploy/docker-compose.prod.yml); only /tmp is writable.
FROM python:3.12-slim AS build

ENV PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /build
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY pyproject.toml README.md ./
COPY app ./app
# setuptools is upgraded too: the copied venv would otherwise ship python:3.12-slim's
# bundled version (CVE-2025-47273, Phase 7 image scan).
# pip is removed from the shipped venv afterwards: the runtime never installs packages, and
# pip's vendored SBOM lists an old setuptools component (Phase 7 image scan).
RUN pip install --upgrade pip setuptools && pip install . && pip uninstall -y pip

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH"

# Apply Debian security updates published after the base image was built (Phase 7 scan:
# openssl, zstd). Rebuilding monthly keeps this current (docs/13 patching).
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 10001 app && \
    useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app

WORKDIR /app
COPY --from=build /opt/venv /opt/venv
COPY --chown=root:root app ./app
COPY --chown=root:root alembic ./alembic
COPY --chown=root:root alembic.ini ./
COPY --chown=root:root scripts ./scripts

# Application code is owned by root and read-only to the app user. Local mode writes
# documents and rendered emails under /app/storage, so that directory alone is the app's.
RUN mkdir -p /app/storage && chown app:app /app/storage

# WP14D (SEC-41): the image fails closed. With ENVIRONMENT=production the settings
# validators require every production parameter (S3 + KMS ARN, SES, https origins, a
# non-default key ring, secure cookies) and the process refuses to start without them.
# Local and rehearsal Compose files set ENVIRONMENT=local explicitly.
ENV ENVIRONMENT=production

USER 10001:10001
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4)"]

# Forwarded headers are trusted only from FORWARDED_ALLOW_IPS (uvicorn default 127.0.0.1);
# production sets it for the private Compose network where only the web BFF reaches the API.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
