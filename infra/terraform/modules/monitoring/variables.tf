variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "account_id" {
  type = string
}

variable "alert_emails" {
  type = list(string)
}

variable "instance_id" {
  type = string
}

variable "db_identifier" {
  type = string
}

variable "distribution_id" {
  type = string
}

variable "cloudtrail_retention_days" {
  type = number
}
