# HAMZ Migration lean production (ODR-008). NOT APPLIED: provisioning needs separate
# owner approval (ODR-007). Offline checks: `terraform init -backend=false`,
# `terraform fmt -check -recursive`, `terraform validate`.
terraform {
  required_version = ">= 1.10.0" # S3-native state locking (use_lockfile)

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Remote state in the bucket created by ../../bootstrap. Partial configuration: the
  # values (bucket name contains the account ID) go in backend.hcl, see
  # backend.hcl.example. `terraform init -backend-config=backend.hcl`.
  # State holds the CloudFront origin-verify secret: it is KMS-encrypted and the bucket
  # is private, TLS-only and optionally restricted to named roles.
  backend "s3" {}
}

provider "aws" {
  region              = local.region # ODR-001: all data in Sydney
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = local.tags
  }
}

# CloudFront viewer certificates and CloudFront metrics live in us-east-1. Only the ACM
# certificate (public, no applicant data) and the CloudFront alarm/SNS topic use it.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = local.tags
  }
}
