output "instance_profile_name" {
  value = aws_iam_instance_profile.app_host.name
}

output "app_host_role_arn" {
  value = aws_iam_role.app_host.arn
}
