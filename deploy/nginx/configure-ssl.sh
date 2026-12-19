#!/bin/sh
set -eu

if [ "${NGINX_SSL_ENABLED:-false}" != "true" ]; then
    exit 0
fi

if ! printf '%s\n' "${DOMAIN:-}" | grep -Eq '^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$'; then
    echo "Set DOMAIN to the public DNS hostname." >&2
    exit 1
fi

certificate_dir="/etc/letsencrypt/live/$DOMAIN"
template="/etc/nginx/tropa/acme.conf.template"
if [ -s "$certificate_dir/fullchain.pem" ] && [ -s "$certificate_dir/privkey.pem" ]; then
    template="/etc/nginx/tropa/ssl.conf.template"
fi

envsubst '${DOMAIN}' < "$template" > /etc/nginx/conf.d/default.conf
