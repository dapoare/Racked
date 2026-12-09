#!/bin/sh
# Railway start: prepare the database and files, create the admin once, then serve.
set -e
python manage.py migrate --noinput
python manage.py collectstatic --noinput
python manage.py ensure_admin
# [::] listens on IPv6 and IPv4, so Railway's private network can reach it.
exec gunicorn racked.wsgi --bind "[::]:${PORT:-8000}" --workers 2 --timeout 30 --access-logfile -
