# DNS, origin certificate path and CloudFront (ODR-008).
# CloudFront flat-rate "Free" plan (CDN + WAF + DDoS) is subscribed in the console after
# the distribution exists; Terraform does not manage the plan. Fallback: Pro (US$15/mo).
resource "aws_route53_zone" "main" {
  name = var.domain_name # moving DNS to Route 53 is an owner decision (US$0.50/month)
}

# CloudFront connects to this name; Caddy holds a matching ACME certificate (DNS-01).
resource "aws_route53_record" "origin" {
  zone_id = aws_route53_zone.main.zone_id
  name    = local.origin_host
  type    = "A"
  ttl     = 300
  records = [var.origin_ip]
}

resource "aws_acm_certificate" "viewer" {
  provider                  = aws.us_east_1
  domain_name               = var.domain_name
  subject_alternative_names = ["www.${var.domain_name}"]
  validation_method         = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "viewer_validation" {
  for_each = {
    for o in aws_acm_certificate.viewer.domain_validation_options : o.domain_name => {
      name   = o.resource_record_name
      type   = o.resource_record_type
      record = o.resource_record_value
    }
  }
  zone_id         = aws_route53_zone.main.zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 300
  records         = [each.value.record]
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "viewer" {
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.viewer.arn
  validation_record_fqdns = [for r in aws_route53_record.viewer_validation : r.fqdn]
}

# Shared secret header: Caddy rejects requests without it, so only this distribution
# can reach the origin. Rotated by re-applying with a new keeper value.
resource "random_password" "origin_verify" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "origin_verify" {
  name   = "/hamz/prod/caddy/ORIGIN_VERIFY_SECRET"
  type   = "SecureString"
  key_id = var.kms_key_arn
  value  = random_password.origin_verify.result
}

resource "aws_ssm_parameter" "origin_host" {
  name  = "/hamz/prod/caddy/ORIGIN_HOST"
  type  = "String"
  value = local.origin_host
}

# Caddy's DNS-01 challenge writes to this zone directly (deploy/caddy/Caddyfile).
resource "aws_ssm_parameter" "route53_zone_id" {
  name  = "/hamz/prod/caddy/ROUTE53_ZONE_ID"
  type  = "String"
  value = aws_route53_zone.main.zone_id
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_origin_request_policy" "all_viewer_except_host" {
  name = "Managed-AllViewerExceptHostHeader"
}

data "aws_cloudfront_response_headers_policy" "security" {
  name = "Managed-SecurityHeadersPolicy"
}

resource "aws_cloudfront_distribution" "main" {
  enabled         = true
  is_ipv6_enabled = true
  http_version    = "http2and3"
  comment         = "${var.name} (ODR-008)"
  aliases         = [var.domain_name, "www.${var.domain_name}"]
  price_class     = "PriceClass_All" # flat-rate plans include all edge locations

  origin {
    origin_id   = "app"
    domain_name = local.origin_host
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_read_timeout    = 60
    }
    custom_header {
      name  = "X-Origin-Verify"
      value = random_password.origin_verify.result
    }
  }

  # Everything dynamic (pages, BFF API, uploads, downloads): never cached at the edge.
  default_cache_behavior {
    target_origin_id           = "app"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
  }

  # Immutable, content-hashed Next.js assets only.
  ordered_cache_behavior {
    path_pattern           = "/_next/static/*"
    target_origin_id       = "app"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = data.aws_cloudfront_cache_policy.optimized.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.viewer.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

resource "aws_route53_record" "apex" {
  for_each = toset(["A", "AAAA"])
  zone_id  = aws_route53_zone.main.zone_id
  name     = var.domain_name
  type     = each.key
  alias {
    name                   = aws_cloudfront_distribution.main.domain_name
    zone_id                = aws_cloudfront_distribution.main.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "www" {
  for_each = toset(["A", "AAAA"])
  zone_id  = aws_route53_zone.main.zone_id
  name     = "www.${var.domain_name}"
  type     = each.key
  alias {
    name                   = aws_cloudfront_distribution.main.domain_name
    zone_id                = aws_cloudfront_distribution.main.hosted_zone_id
    evaluate_target_health = false
  }
}

locals {
  origin_host = "origin.${var.domain_name}"
}
