output "route53_zone_id" {
  value = aws_route53_zone.main.zone_id
}

output "route53_zone_arn" {
  value = aws_route53_zone.main.arn
}

output "route53_name_servers" {
  value = aws_route53_zone.main.name_servers
}

output "distribution_id" {
  value = aws_cloudfront_distribution.main.id
}

output "distribution_domain" {
  value = aws_cloudfront_distribution.main.domain_name
}
