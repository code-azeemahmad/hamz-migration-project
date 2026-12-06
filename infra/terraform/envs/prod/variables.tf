variable "aws_account_id" {
  description = "Production AWS account ID (guards against applying to the wrong account)."
  type        = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "aws_account_id must be a 12-digit AWS account ID."
  }
}

variable "domain_name" {
  description = "Apex domain served through CloudFront (owner decision; DNS move needs authorisation)."
  type        = string
}

variable "alert_emails" {
  description = "Addresses for budget and alarm notifications (owner decision)."
  type        = list(string)
}

variable "monthly_budget_usd" {
  description = "AWS Budgets monthly alert threshold (ODR-008 target: US$60). Alerts only, not a cap."
  type        = number
  default     = 60
}

variable "github_repository" {
  description = "owner/repo allowed to deploy via GitHub OIDC (environment 'production' only)."
  type        = string
  default     = "code-azeemahmad/hamz-migration-project"
}

variable "create_github_oidc_provider" {
  description = "Set false if the account already has the GitHub Actions OIDC provider."
  type        = bool
  default     = true
}

variable "instance_type" {
  description = "Application host. t4g.small (2 GiB) per ODR-008; t4g.medium needs owner approval (cost)."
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

variable "github_oidc_subject_prefix" {
  description = "Exact OIDC 'sub' prefix for the repository. GitHub's immutable subjects look like repo:<owner>@<owner_id>/<repo>@<repo_id>; read it with: gh api repos/<owner>/<repo>/actions/oidc/customization/sub (sub_claim_prefix). null = repo:<github_repository>."
  type        = string
  default     = null
}
