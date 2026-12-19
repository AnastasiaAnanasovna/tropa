#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
    echo "Usage: sh deploy/init-letsencrypt.sh DOMAIN EMAIL" >&2
    exit 1
fi

cd "$(dirname "$0")/.."
export DOMAIN="$1"
email="$2"
export SECURE_SSL_ENABLED=true

if ! printf '%s\n' "$DOMAIN" | grep -Eq '^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$'; then
    echo "Specify a public DNS hostname." >&2
    exit 1
fi

compose() {
    docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl "$@"
}

# The loopback smoke-test service must release port 80 before the TLS service.
compose config --quiet
compose stop nginx
compose up -d --build --wait db web nginx-ssl
compose run --rm --no-deps certbot certonly \
    --webroot -w /var/www/certbot --cert-name "$DOMAIN" -d "$DOMAIN" \
    --email "$email" --agree-tos --non-interactive --keep-until-expiring

# The Nginx entrypoint now sees the issued files and selects the TLS template.
compose up -d --wait --force-recreate --no-deps nginx-ssl
compose exec -T nginx-ssl nginx -t
