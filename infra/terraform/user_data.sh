#!/bin/bash
# First boot of the HAMZ app host (Amazon Linux 2023, arm64). Installs Docker, the
# Compose plugin and the CloudWatch agent; the SSM agent ships with AL2023.
# The app itself is deployed later by deploy/deploy.sh via SSM Run Command.
set -euo pipefail
dnf -y update
dnf -y install docker amazon-cloudwatch-agent python3
systemctl enable --now docker

mkdir -p /usr/local/lib/docker/cli-plugins
COMPOSE_VERSION="v2.40.3" # placeholder pin: confirm the current release and checksum at WP-AWS-04L
curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-compose \
  "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-aarch64"
chmod 755 /usr/local/lib/docker/cli-plugins/docker-compose

# Memory and disk metrics (free tier covers a handful of custom metrics).
cat >/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json <<'JSON'
{
  "metrics": {
    "namespace": "HAMZ/Host",
    "append_dimensions": { "InstanceId": "${aws:InstanceId}" },
    "metrics_collected": {
      "mem": { "measurement": ["mem_used_percent"], "metrics_collection_interval": 300 },
      "disk": { "measurement": ["used_percent"], "resources": ["/"], "metrics_collection_interval": 300 }
    }
  }
}
JSON
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json -s

install -d -m 700 /etc/hamz
install -d -m 755 /opt/hamz
