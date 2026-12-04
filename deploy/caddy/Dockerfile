# Caddy with two plugins (ODR-008):
# - caddy-dns/route53: origin certificate via ACME DNS-01, because the security group
#   admits only CloudFront, so HTTP-01/TLS-ALPN-01 challenges cannot reach the host.
# - caddy-trusted-cloudfront: trusts X-Forwarded-For only from AWS CloudFront ranges.
# Pin plugin versions before the first production build (WP-AWS-04L).
FROM caddy:2-builder-alpine AS build
RUN xcaddy build \
    --with github.com/caddy-dns/route53 \
    --with github.com/xcaddy/caddy-trusted-cloudfront

FROM caddy:2-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
