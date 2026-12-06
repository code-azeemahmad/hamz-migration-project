variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "account_id" {
  type = string
}

variable "documents_bucket_arn" {
  type = string
}

variable "kms_key_arn" {
  type = string
}

variable "ses_resource_arns" {
  description = "SES identity and configuration set ARNs the host may send through."
  type        = list(string)
}

variable "log_group_arn" {
  type = string
}

variable "route53_zone_arn" {
  type = string
}

variable "ses_sender_domain" {
  description = "Domain the app sends From; ses:SendEmail is limited to From addresses on it."
  type        = string
}
