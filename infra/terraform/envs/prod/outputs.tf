output "app_instance_id" {
  value = module.compute.instance_id
}

output "app_public_ip" {
  value = module.compute.public_ip
}

output "db_endpoint" {
  value = module.database.address
}

output "documents_bucket" {
  value = module.storage.documents_bucket_id
}

# Use this ARN (not the alias) for S3_KMS_KEY_ID: the bucket policy compares key ARNs.
output "kms_key_arn" {
  value = module.storage.kms_key_arn
}

output "ses_configuration_set" {
  value = module.email.configuration_set_name
}

output "cloudfront_domain" {
  value = module.edge.distribution_domain
}

output "route53_name_servers" {
  description = "Set these at the domain registrar only after the owner authorises the DNS move."
  value       = module.edge.route53_name_servers
}

output "github_deploy_role_arn" {
  value = module.deployment.github_deploy_role_arn
}

output "app_host_role_arn" {
  value = module.iam.app_host_role_arn
}
