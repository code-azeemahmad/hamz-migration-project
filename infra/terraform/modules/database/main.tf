# RDS PostgreSQL 16, single-AZ db.t4g.micro (ODR-008). Recovery: automated backups with
# 7-day point-in-time restore (ADR-013 RPO 1 h / RTO 4 h), deletion protection, final
# snapshot. App and migration roles (hamz_app / hamz_migration, SEC-16) are created by
# the bootstrap SQL in docs/13-production-runbook.md, not by Terraform, so their
# passwords never enter Terraform state.
resource "aws_db_subnet_group" "main" {
  name       = var.name
  subnet_ids = var.private_subnet_ids
}

resource "aws_db_parameter_group" "pg16" {
  name   = "${var.name}-pg16"
  family = "postgres16"

  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot" # static parameter; matches what RDS stores (no drift)
  }
  # Statement text can contain applicant data: keep statement logging off.
  parameter {
    name  = "log_statement"
    value = "none"
  }
  parameter {
    name  = "log_min_duration_statement"
    value = "-1"
  }
}

resource "aws_db_instance" "main" {
  identifier                  = var.name
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = var.instance_class
  allocated_storage           = 20
  max_allocated_storage       = 50
  storage_type                = "gp3"
  storage_encrypted           = true
  kms_key_id                  = var.kms_key_arn
  db_name                     = "hamz"
  username                    = "hamz_admin"
  manage_master_user_password = true # Secrets Manager (~US$0.40/month); break-glass only
  multi_az                    = false
  publicly_accessible         = false
  db_subnet_group_name        = aws_db_subnet_group.main.name
  vpc_security_group_ids      = [var.db_security_group_id]
  parameter_group_name        = aws_db_parameter_group.pg16.name
  availability_zone           = var.availability_zone # same AZ as the host: no cross-AZ data charges

  backup_retention_period   = 7
  backup_window             = "16:00-17:00" # 02:00-03:00 AEST
  maintenance_window        = "sun:17:30-sun:18:30"
  copy_tags_to_snapshot     = true
  deletion_protection       = true
  skip_final_snapshot       = false
  final_snapshot_identifier = "${var.name}-final"
  delete_automated_backups  = false

  auto_minor_version_upgrade            = true
  performance_insights_enabled          = true
  performance_insights_retention_period = 7 # free tier
  performance_insights_kms_key_id       = var.kms_key_arn
  ca_cert_identifier                    = "rds-ca-rsa2048-g1"
}
