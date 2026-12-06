# One EC2 t4g.small (ARM, Amazon Linux 2023) running Docker Compose: caddy, web, api,
# worker (deploy/docker-compose.prod.yml). No SSH: admin via SSM Session Manager.
# Images are built in GitHub Actions and pulled from private GHCR by digest; nothing is
# built on this host.
data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

resource "aws_instance" "app" {
  ami                     = data.aws_ssm_parameter.al2023_arm64.value
  instance_type           = var.instance_type
  subnet_id               = var.subnet_id
  vpc_security_group_ids  = [var.security_group_id]
  iam_instance_profile    = var.instance_profile_name
  disable_api_termination = true
  monitoring              = false # basic 5-minute metrics are free
  user_data               = file("${path.module}/user_data.sh")

  # Standard credits: no surprise CPU-credit surcharges (T-family default is unlimited).
  credit_specification {
    cpu_credits = "standard"
  }

  metadata_options {
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 2          # containers (Caddy DNS-01, awslogs) reach IMDS
    http_endpoint               = "enabled"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 30
    encrypted             = true
    kms_key_id            = var.kms_key_arn
    delete_on_termination = true
    tags                  = { Name = "${var.name}-root", Backup = "weekly" }
  }

  lifecycle {
    ignore_changes = [ami, user_data] # AMI moves are deliberate host rebuilds (runbook)
  }

  tags = { Name = "${var.name}-app" }
}

resource "aws_eip" "app" {
  domain   = "vpc"
  instance = aws_instance.app.id
  tags     = { Name = "${var.name}-app" }
}
