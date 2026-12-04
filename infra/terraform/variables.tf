variable "aws_account_id" {
  description = "The production AWS account ID (guards against applying to the wrong account)."
  type        = string
}

variable "domain_name" {
  description = "Apex domain served through CloudFront, e.g. hamzmigration.com.au (owner decision)."
  type        = string
}

variable "alert_emails" {
  description = "Addresses for budget and alarm notifications (owner decision)."
  type        = list(string)
}

variable "monthly_budget_usd" {
  description = "AWS Budgets monthly cost limit (ODR-008 target: under US$60)."
  type        = number
  default     = 60
}

variable "github_repository" {
  description = "owner/repo allowed to deploy via GitHub OIDC (environment 'production' only)."
  type        = string
}

variable "instance_type" {
  description = "Application host. t4g.small (2 GB) per ODR-008; t4g.medium is the first growth step."
  type        = string
  default     = "t4g.small"
}

variable "db_instance_class" {
  description = "RDS instance class. db.t4g.micro single-AZ per ODR-008."
  type        = string
  default     = "db.t4g.micro"
}

variable "cloudtrail_retention_days" {
  description = "Days to keep CloudTrail logs in S3 (owner/legal decision; default 365)."
  type        = number
  default     = 365
}

locals {
  name   = "hamz-prod"
  region = "ap-southeast-2"
  tags = {
    Project     = "hamz-migration"
    Environment = "production"
    ManagedBy   = "terraform"
    Decision    = "ODR-008"
  }
  origin_host = "origin.${var.domain_name}"
}
