# syntax=docker/dockerfile:1.7

ARG PYTHON_VERSION=3.13

FROM python:${PYTHON_VERSION}-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN groupadd --gid 1000 app \
    && useradd --uid 1000 --gid app --create-home --shell /usr/sbin/nologin app


FROM base AS dev

ENV COVERAGE_RCFILE=/pyproject.toml

COPY backend/requirements /tmp/requirements
RUN python -m pip install --no-cache-dir -r /tmp/requirements/dev.txt

COPY --chown=app:app backend /app
COPY pyproject.toml /pyproject.toml

USER app

EXPOSE 8000

CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]


FROM base AS builder

COPY backend/requirements /tmp/requirements
RUN python -m venv /opt/venv \
    && /opt/venv/bin/python -m pip install --no-cache-dir -r /tmp/requirements/base.txt


FROM base AS prod

ENV PATH="/opt/venv/bin:${PATH}" \
    DJANGO_SETTINGS_MODULE=config.settings.prod

COPY --from=builder /opt/venv /opt/venv
COPY --chown=app:app backend /app

RUN mkdir -p /app/staticfiles /app/media \
    && chown app:app /app/staticfiles /app/media \
    && chmod 755 /app/entrypoint-prod.sh

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=5 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz/', timeout=4).close()"]

ENTRYPOINT ["/app/entrypoint-prod.sh"]
CMD ["gunicorn", "--config", "gunicorn.conf.py", "config.wsgi:application"]

