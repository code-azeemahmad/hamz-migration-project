output "identity_arn" {
  value = aws_sesv2_email_identity.domain.arn
}

output "configuration_set_arn" {
  value = aws_sesv2_configuration_set.main.arn
}

output "configuration_set_name" {
  value = aws_sesv2_configuration_set.main.configuration_set_name
}
