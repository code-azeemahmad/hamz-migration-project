output "app_instance_id" {
  value = aws_instance.app.id
}

output "app_public_ip" {
  value = aws_eip.app.public_ip
}

output "db_endpoint" {
  value = aws_db_instance.main.address
}

output "documents_bucket" {
  value = aws_s3_bucket.documents.id
}

# Use this ARN (not the alias) for S3_KMS_KEY_ID: the bucket policy compares key ARNs.
output "kms_key_arn" {
  value = aws_kms_key.main.arn
}

output "ses_configuration_set" {
  value = aws_sesv2_configuration_set.main.configuration_set_name
}

output "cloudfront_domain" {
  value = aws_cloudfront_distribution.main.domain_name
}

output "route53_name_servers" {
  description = "Set these at the domain registrar to move DNS to Route 53."
  value       = aws_route53_zone.main.name_servers
}

output "github_deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}
