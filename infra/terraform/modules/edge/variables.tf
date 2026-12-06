variable "name" {
  type = string
}

variable "domain_name" {
  description = "Apex domain (owner decision; DNS moves to Route 53 only after authorisation)."
  type        = string
}

variable "origin_ip" {
  description = "Elastic IP of the app host (CloudFront origin)."
  type        = string
}

variable "kms_key_arn" {
  type = string
}
