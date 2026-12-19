"""Gunicorn settings for the production image."""

import os

bind = "0.0.0.0:8000"
workers = int(os.environ.get("WEB_CONCURRENCY", "3"))
timeout = int(os.environ.get("GUNICORN_TIMEOUT", "60"))
accesslog = "-"
errorlog = "-"
# Do not log IP addresses, query strings, credentials or request bodies.
access_log_format = "%(m)s %(U)s %(s)s %(B)s %(L)s"
