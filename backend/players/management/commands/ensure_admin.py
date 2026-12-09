"""Creates the admin account from DJANGO_SUPERUSER_EMAIL / _PASSWORD / _NAME if it doesn't exist yet.

Runs on every deploy; does nothing when the variables are unset or the account already exists
(it never overwrites a password you've since changed in the admin).
"""
import os

from django.core.management.base import BaseCommand

from players.models import User


class Command(BaseCommand):
    help = 'Create the admin account from environment variables, once.'

    def handle(self, *args, **opts):
        email = os.environ.get('DJANGO_SUPERUSER_EMAIL', '').strip().lower()
        password = os.environ.get('DJANGO_SUPERUSER_PASSWORD', '')
        if not email or not password:
            self.stdout.write('ensure_admin: DJANGO_SUPERUSER_EMAIL/PASSWORD not set, skipping.')
            return
        if User.objects.filter(email__iexact=email).exists():
            self.stdout.write('ensure_admin: admin account already exists.')
            return
        name = os.environ.get('DJANGO_SUPERUSER_NAME', 'Admin').strip() or 'Admin'
        base, n = name[:13], 1
        while User.objects.filter(name__iexact=name).exists():
            n += 1
            name = f'{base}{n}'
        User.objects.create_superuser(email, password, name=name)
        self.stdout.write(self.style.SUCCESS(f'ensure_admin: created admin {email}.'))
