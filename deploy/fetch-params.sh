#!/usr/bin/env bash
# Write one env file per service from SSM Parameter Store (ODR-008).
#
# Parameters live under /hamz/prod/<service>/<NAME> (SecureString for secrets), e.g.
#   /hamz/prod/api/DATABASE_URL    /hamz/prod/web/NEXT_PUBLIC_SITE_URL
#   /hamz/prod/caddy/ORIGIN_HOST   /hamz/prod/migrate/MIGRATION_DATABASE_URL
# Output: /etc/hamz/<service>.env, root:root, mode 600. Values are never printed.
# Runs on the EC2 host with the instance role (ssm:GetParametersByPath on /hamz/prod/*
# and kms:Decrypt on the parameter key). Requires the AWS CLI v2 (Amazon Linux 2023).
set -euo pipefail
umask 077

PREFIX="${HAMZ_PARAM_PREFIX:-/hamz/prod}"
OUT_DIR="${HAMZ_ENV_DIR:-/etc/hamz}"
REGION="${AWS_REGION:-ap-southeast-2}"
SERVICES=(caddy web api migrate)

install -d -m 700 -o root -g root "$OUT_DIR"

for svc in "${SERVICES[@]}"; do
  tmp="$(mktemp "$OUT_DIR/.${svc}.env.XXXXXX")"
  aws ssm get-parameters-by-path \
    --region "$REGION" \
    --path "$PREFIX/$svc/" \
    --recursive \
    --with-decryption \
    --query 'Parameters[].[Name,Value]' \
    --output json |
    python3 -c '
import json, re, sys
rows = json.load(sys.stdin)
if not rows:
    sys.exit("no parameters found for service")
for name, value in rows:
    key = name.rsplit("/", 1)[-1]
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
        sys.exit(f"invalid parameter name: {key}")
    if "\n" in value or "\r" in value:
        sys.exit(f"multi-line value not allowed: {key}")
    print(f"{key}={value}")
' >"$tmp"
  chmod 600 "$tmp"
  mv -f "$tmp" "$OUT_DIR/$svc.env"
  echo "wrote $OUT_DIR/$svc.env ($(wc -l <"$OUT_DIR/$svc.env") variables)"
done
