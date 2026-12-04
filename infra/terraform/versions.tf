# HAMZ Migration lean production (ODR-008). NOT APPLIED: provisioning needs separate
# owner approval (ODR-007). Validate offline only: `terraform init -backend=false`,
# `terraform fmt -check -recursive`, `terraform validate`.
terraform {
  required_version = ">= 1.9.0"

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

  # Remote state (bucket + KMS created once by hand during WP-AWS-02L). State holds the
  # CloudFront origin-verify secret, so it must be encrypted and access-restricted.
  # backend "s3" {
  #   bucket       = "hamz-prod-tfstate-<account-id>"
  #   key          = "prod/terraform.tfstate"
  #   region       = "ap-southeast-2"
  #   encrypt      = true
  #   kms_key_id   = "alias/hamz-tfstate"
  #   use_lockfile = true
  # }
}

provider "aws" {
  region              = "ap-southeast-2" # ODR-001: all data in Sydney
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = local.tags
  }
}

# CloudFront viewer certificates must live in us-east-1. Only the ACM certificate
# (public, no applicant data) and CloudFront metrics alarms use this provider.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = local.tags
  }
}
