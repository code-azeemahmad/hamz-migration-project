# Production composition: one environment, ap-southeast-2 (ODR-001, ODR-008).
locals {
  name   = "hamz-prod"
  region = "ap-southeast-2"
  tags = {
    Project     = "hamz-migration"
    Environment = "production"
    ManagedBy   = "terraform"
    Decision    = "ODR-008"
  }
}

module "network" {
  source = "../../modules/network"
  name   = local.name
  region = local.region
}

module "storage" {
  source     = "../../modules/storage"
  name       = local.name
  account_id = var.aws_account_id
}

module "malware_protection" {
  source      = "../../modules/malware-protection"
  name        = local.name
  region      = local.region
  account_id  = var.aws_account_id
  bucket_id   = module.storage.documents_bucket_id
  bucket_arn  = module.storage.documents_bucket_arn
  kms_key_arn = module.storage.kms_key_arn
}

module "database" {
  source               = "../../modules/database"
  name                 = local.name
  private_subnet_ids   = module.network.private_subnet_ids
  db_security_group_id = module.network.db_security_group_id
  kms_key_arn          = module.storage.kms_key_arn
  availability_zone    = module.network.azs[0]
  instance_class       = var.db_instance_class
}

module "iam" {
  source               = "../../modules/iam"
  name                 = local.name
  region               = local.region
  account_id           = var.aws_account_id
  documents_bucket_arn = module.storage.documents_bucket_arn
  kms_key_arn          = module.storage.kms_key_arn
  ses_resource_arns    = [module.email.identity_arn, module.email.configuration_set_arn]
  ses_sender_domain    = var.domain_name
  log_group_arn        = module.monitoring.log_group_arn
  route53_zone_arn     = module.edge.route53_zone_arn
}

module "compute" {
  source                = "../../modules/compute"
  name                  = local.name
  instance_type         = var.instance_type
  subnet_id             = module.network.public_subnet_ids[0]
  security_group_id     = module.network.app_security_group_id
  instance_profile_name = module.iam.instance_profile_name
  kms_key_arn           = module.storage.kms_key_arn
}

module "edge" {
  source = "../../modules/edge"
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }
  name        = local.name
  domain_name = var.domain_name
  origin_ip   = module.compute.public_ip
  kms_key_arn = module.storage.kms_key_arn
}

module "email" {
  source          = "../../modules/email"
  name            = local.name
  domain_name     = var.domain_name
  route53_zone_id = module.edge.route53_zone_id
}

module "monitoring" {
  source = "../../modules/monitoring"
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }
  name                      = local.name
  region                    = local.region
  account_id                = var.aws_account_id
  alert_emails              = var.alert_emails
  instance_id               = module.compute.instance_id
  db_identifier             = module.database.identifier
  distribution_id           = module.edge.distribution_id
  cloudtrail_retention_days = var.cloudtrail_retention_days
}

module "budgets" {
  source            = "../../modules/budgets"
  name              = local.name
  monthly_limit_usd = var.monthly_budget_usd
  alert_emails      = var.alert_emails
}

module "deployment" {
  source                     = "../../modules/deployment"
  name                       = local.name
  region                     = local.region
  github_repository          = var.github_repository
  github_oidc_subject_prefix = coalesce(var.github_oidc_subject_prefix, "repo:${var.github_repository}")
  instance_arn               = module.compute.instance_arn
  kms_key_arn                = module.storage.kms_key_arn
  create_oidc_provider       = var.create_github_oidc_provider
}
