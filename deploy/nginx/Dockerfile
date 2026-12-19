# syntax=docker/dockerfile:1.7
FROM node:24-slim AS builder
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_APP_VERSION=2.0.0
ENV VITE_APP_VERSION=${VITE_APP_VERSION}
RUN npm run build

FROM nginx:1.27-alpine AS prod
COPY --from=builder /app/dist/ /usr/share/nginx/html/
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/tropa.conf /etc/nginx/conf.d/00-tropa.conf
COPY deploy/nginx/locations.conf deploy/nginx/security.conf \
     deploy/nginx/ssl.conf.template deploy/nginx/acme.conf.template /etc/nginx/tropa/
COPY deploy/nginx/configure-ssl.sh /docker-entrypoint.d/40-tropa-configure-ssl.sh
RUN chmod 755 /docker-entrypoint.d/40-tropa-configure-ssl.sh \
    && mkdir -p /srv/static /srv/media /var/www/certbot

EXPOSE 80 443
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/nginx-healthz || exit 1
