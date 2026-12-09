"""The RACKED admin: Django's admin with the game's look and a stats dashboard."""
from datetime import timedelta

from django.contrib import admin
from django.db.models import Count, Q
from django.utils import timezone


class RackedAdminSite(admin.AdminSite):
    site_header = 'RACKED'
    site_title = 'RACKED admin'
    index_title = 'Dashboard'
    site_url = '/'  # "View site" opens the game
    enable_nav_sidebar = True

    def index(self, request, extra_context=None):
        from .models import Match, User
        now = timezone.now()
        day, week = now - timedelta(days=1), now - timedelta(days=7)
        players = User.objects.filter(is_staff=False)
        counts = Match.objects.aggregate(
            total=Count('id'),
            online=Count('id', filter=Q(mode=Match.ONLINE)),
            bot=Count('id', filter=Q(mode=Match.BOT)),
            today=Count('id', filter=Q(played_at__gte=day)),
            week=Count('id', filter=Q(played_at__gte=week)),
        )
        stats = [
            {'label': 'Players', 'value': players.count(), 'note': f'+{players.filter(date_joined__gte=week).count()} this week', 'tone': 'red'},
            {'label': 'Active today', 'value': players.filter(last_login__gte=day).count(), 'note': 'signed in in the last 24 h', 'tone': 'blue'},
            {'label': 'Matches', 'value': counts['total'], 'note': f'{counts["online"]} online · {counts["bot"]} vs bot', 'tone': 'gold'},
            {'label': 'Matches today', 'value': counts['today'], 'note': f'{counts["week"]} this week', 'tone': 'green'},
        ]
        context = {
            'stats': stats,
            'top_players': User.objects.filter(is_active=True, online_played__gt=0).order_by('-rating', '-online_won')[:8],
            'recent_matches': Match.objects.select_related('player1', 'player2')[:8],
            'newest_players': players.order_by('-date_joined')[:6],
            **(extra_context or {}),
        }
        return super().index(request, context)
