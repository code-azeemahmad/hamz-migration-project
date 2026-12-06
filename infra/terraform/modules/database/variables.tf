variable "name" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "db_security_group_id" {
  type = string
}

variable "kms_key_arn" {
  type = string
}

variable "availability_zone" {
  description = "Same AZ as the app host: no cross-AZ data charges."
  type        = string
}

variable "instance_class" {
  type = string
}
