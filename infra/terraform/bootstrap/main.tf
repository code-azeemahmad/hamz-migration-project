# Remote-state bootstrap (run ONCE, before envs/prod). Creates the encrypted, versioned,
# private S3 bucket that holds envs/prod state, with S3-native state locking
# (`use_lockfile`, Terraform >= 1.10: no DynamoDB table needed).
#
# This stack keeps its own state locally (bootstrap/terraform.tfstate, git-ignored). It
# holds no secrets: only bucket and key identifiers. Back that file up with the runbook
# records; losing it only means importing these resources again.
#
# NOT APPLIED. Applying needs owner approval (ODR-007). Cost: KMS key US$1/month plus a
# few cents of S3 storage and requests.
terraform {
  required_version = ">= 1.10.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region              = "ap-southeast-2"
  allowed_account_ids = [var.aws_account_id]
  default_tags {
    tags = {
      Project     = "hamz-migration"
      Environment = "production"
      ManagedBy   = "terraform"
      Stack       = "tfstate-bootstrap"
    }
  }
}

variable "aws_account_id" {
  description = "Production AWS account ID (guards against using the wrong account)."
  type        = string
}

variable "state_admin_role_arns" {
  description = "IAM role ARNs allowed to read and write Terraform state (for example the owner's federated role). Empty = account root policy only."
  type        = list(string)
  default     = []
}

locals {
  bucket = "hamz-prod-tfstate-${var.aws_account_id}"
}

resource "aws_kms_key" "state" {
  description             = "hamz-prod Terraform state encryption"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_kms_alias" "state" {
  name          = "alias/hamz-tfstate"
  target_key_id = aws_kms_key.state.key_id
}

resource "aws_s3_bucket" "state" {
  bucket = local.bucket
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_ownership_controls" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.state.arn
    }
    bucket_key_enabled = true
  }
}

# Keep 90 days of old state versions for recovery.
resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    id     = "noncurrent-state"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 90
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

data "aws_iam_policy_document" "state" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  dynamic "statement" {
    for_each = length(var.state_admin_role_arns) > 0 ? [1] : []
    content {
      sid       = "OnlyStateAdmins"
      effect    = "Deny"
      actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
      resources = ["${aws_s3_bucket.state.arn}/*"]
      principals {
        type        = "*"
        identifiers = ["*"]
      }
      condition {
        test     = "ArnNotLike"
        variable = "aws:PrincipalArn"
        values   = var.state_admin_role_arns
      }
    }
  }
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id
  policy = data.aws_iam_policy_document.state.json
}

output "state_bucket" {
  value = aws_s3_bucket.state.id
}

output "state_kms_key_arn" {
  value = aws_kms_key.state.arn
}
