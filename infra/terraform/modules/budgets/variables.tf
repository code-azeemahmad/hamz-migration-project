variable "name" {
  type = string
}

variable "monthly_limit_usd" {
  description = "Monthly cost limit for alerts (ODR-008 target: US$60)."
  type        = number
}

variable "alert_emails" {
  type = list(string)
}
