variable "name" {
  type = string
}

variable "instance_type" {
  description = "t4g.small (2 GiB) per ODR-008; t4g.medium is the first growth step."
  type        = string
}

variable "subnet_id" {
  type = string
}

variable "security_group_id" {
  type = string
}

variable "instance_profile_name" {
  type = string
}

variable "kms_key_arn" {
  type = string
}
