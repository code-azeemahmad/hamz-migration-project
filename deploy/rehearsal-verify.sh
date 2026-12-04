#!/usr/bin/env bash
# Verify the LOCAL production rehearsal (deploy/docker-compose.rehearsal.yml).
# Synthetic data only; the S3 API is the local moto emulator; nothing touches AWS.
#  1. Caddy serves the site over HTTPS (internal CA) with HSTS.
#  2. The API is not reachable from the host (only through the web BFF).
#  3. Containers run read-only as non-root.
#  4. Document lifecycle: upload -> quarantine (SCANNING) -> simulated GuardDuty tag
#     NO_THREATS_FOUND -> the *worker container* promotes it to clean/ (AVAILABLE).
set -euo pipefail
cd "$(dirname "$0")"
COMPOSE=(docker compose -f docker-compose.rehearsal.yml)

echo "1. HTTPS front door"
headers="$(curl -sk -o /dev/null -D - https://localhost:8443/)"
grep -qi '^HTTP/[0-9.]* 200' <<<"$headers" || { echo "site not 200"; exit 1; }
grep -qi '^strict-transport-security:' <<<"$headers" || { echo "missing HSTS"; exit 1; }
curl -sk -o /dev/null -w '   / -> %{http_code}\n' https://localhost:8443/

echo "2. API not published on the host"
bindings="$(docker inspect -f '{{json .HostConfig.PortBindings}}' "$("${COMPOSE[@]}" ps -q api)")"
[ "$bindings" = "{}" ] || [ "$bindings" = "null" ] || { echo "api has published ports: $bindings"; exit 1; }
echo "   api has no published port"

echo "3. Container hardening"
for svc in api worker web; do
  cid="$("${COMPOSE[@]}" ps -q "$svc")"
  ro="$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$cid")"
  user="$(docker exec "$cid" id -u)"
  echo "   $svc read_only=$ro uid=$user"
  [ "$ro" = "true" ] && [ "$user" != "0" ] || { echo "hardening check failed for $svc"; exit 1; }
done

echo "4. Upload -> quarantine -> verdict -> worker promotion"
"${COMPOSE[@]}" exec -T api python - <<'PY'
import time
from uuid import uuid4

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.documents import Document
from app.models.enums import DocCategory, DocScanStatus, DocStatus, UserStatus
from app.models.identity import Role, User, UserRole
from app.models.intake import Applicant
from app.scanner.guardduty import GUARDDUTY_TAG
from app.security.passwords import hash_password
from app.security.rbac import AuthenticatedPrincipal
from app.security.sessions import SessionService
from app.services.document_service import DocumentService
from app.storage.factory import get_s3_client, get_storage

PDF = b"%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj\ntrailer\n<<\n>>\n%%EOF"
BUCKET = "hamz-rehearsal-documents"
db = SessionLocal()
email = f"rehearsal.{uuid4().hex[:8]}@example.com"
user = User(email=email, email_normalized=email, full_name="Rehearsal Applicant",
            password_hash=hash_password("Rehearsal!Passw0rd#1"), status=UserStatus.ACTIVE)
db.add(user); db.flush()
db.add(UserRole(user_id=user.id, role_id=db.scalar(select(Role.id).where(Role.code == "applicant"))))
app = Applicant(user_id=user.id, full_name="Rehearsal Applicant", email_normalized=email)
db.add(app); db.flush()
issued = SessionService(db).create_session(user_id=user.id, ip_hash="r", user_agent_hash="r")
db.commit()
p = AuthenticatedPrincipal(user=user, session=issued.record, roles=frozenset({"applicant"}),
    permissions=frozenset({"document:upload", "document:read", "document:download"}),
    applicant_id=app.id, correlation_id=uuid4(), ip_hash="r")
doc = DocumentService(db).upload_document(file_bytes=PDF, filename="synthetic.pdf",
    declared_mime="application/pdf", applicant_id=app.id, category=DocCategory.IDENTITY, principal=p)
assert doc.scan_status == DocScanStatus.SCANNING and doc.storage_prefix == "quarantine/", doc.scan_status
key = f"quarantine/{doc.object_key}"
s3 = get_s3_client()
s3.head_object(Bucket=BUCKET, Key=key)
print(f"   uploaded -> {key} ({doc.scan_status.value}/{doc.document_status.value})")
# Simulate GuardDuty Malware Protection writing its verdict tag.
s3.put_object_tagging(Bucket=BUCKET, Key=key,
    Tagging={"TagSet": [{"Key": GUARDDUTY_TAG, "Value": "NO_THREATS_FOUND"}]})
for _ in range(30):
    db.expire_all()
    d = db.get(Document, doc.id)
    if d.scan_status == DocScanStatus.CLEAN:
        break
    time.sleep(1)
assert d.scan_status == DocScanStatus.CLEAN and d.document_status == DocStatus.AVAILABLE, d.scan_status
assert get_storage().exists(f"clean/{doc.object_key}") and not get_storage().exists(key)
print(f"   worker promoted -> clean/{doc.object_key} (CLEAN/AVAILABLE)")
PY
echo "REHEARSAL OK"
