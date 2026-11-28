from dataclasses import dataclass


@dataclass(frozen=True)
class OutboxJobSpec:
    job_type: str
    idempotency_key: str
    payload: dict[str, object]
