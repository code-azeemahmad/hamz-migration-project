# Caddy with two plugins (ODR-008):
# - caddy-dns/route53: origin certificate via ACME DNS-01, because the security group
#   admits only CloudFront, so HTTP-01/TLS-ALPN-01 challenges cannot reach the host.
# - caddy-trusted-cloudfront: trusts X-Forwarded-For only from AWS CloudFront ranges.
# Plugins are pinned (Route 53 by release, CloudFront by reviewed commit: the module only
# fetches AWS's published CloudFront IP list). The module path was previously mistyped
# (github.com/xcaddy/...), so this image could not build; found by the CI build check.
FROM caddy:2-builder-alpine AS build
RUN xcaddy build \
    --with github.com/caddy-dns/route53@v1.6.3 \
    --with github.com/xcaddyplugins/caddy-trusted-cloudfront@0a0864e80f1c9cba4bfe1787ec19324df1abfe0b

FROM caddy:2-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
