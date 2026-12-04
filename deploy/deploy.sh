#!/usr/bin/env bash
# Deploy one immutable image tag on the production host (ODR-008).
# Invoked through SSM Run Command by .github/workflows/deploy.yml (no SSH), which
# unpacks deploy/ into /opt/hamz/deploy first:
#   /opt/hamz/deploy/deploy.sh <image-tag>   (runs as root under SSM)
# Steps: refresh env files -> ECR login -> pull -> migrate -> restart -> health check.
# Roll back by running it again with the previous tag (migrations must stay
# backward-compatible for one release).
set -euo pipefail
cd "$(dirname "$0")"

IMAGE_TAG="${1:?usage: deploy.sh <image-tag>}"
REGION="${AWS_REGION:-ap-southeast-2}"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
export IMAGE_TAG ECR_REGISTRY

./fetch-params.sh
aws ecr get-login-password --region "$REGION" |
  docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
docker compose -f docker-compose.prod.yml --profile migrate pull --quiet
./migrate.sh
docker compose -f docker-compose.prod.yml up -d --remove-orphans

for _ in $(seq 1 30); do
  if docker compose -f docker-compose.prod.yml ps --format json api web |
    python3 -c 'import json,sys; rows=[json.loads(l) for l in sys.stdin if l.strip()]; sys.exit(0 if rows and all(r.get("Health")=="healthy" for r in rows) else 1)'; then
    echo "deployed $IMAGE_TAG"
    docker image prune -f >/dev/null
    exit 0
  fi
  sleep 5
done
echo "health check failed for $IMAGE_TAG" >&2
docker compose -f docker-compose.prod.yml ps >&2
exit 1
