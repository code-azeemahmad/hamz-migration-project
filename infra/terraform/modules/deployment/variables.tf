variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "github_repository" {
  description = "owner/repo allowed to deploy (environment 'production' only)."
  type        = string
}

variable "instance_arn" {
  type = string
}

variable "create_oidc_provider" {
  description = "false if the account already has the GitHub OIDC provider (one per account)."
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "Application KMS key; encrypts the short-lived image-pull token in Parameter Store."
  type        = string
}
