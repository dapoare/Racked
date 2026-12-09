from django.contrib.admin.apps import AdminConfig


class RackedAdminConfig(AdminConfig):
    """Django's admin, using the RACKED admin site (players/admin_site.py)."""
    default_site = 'players.admin_site.RackedAdminSite'
