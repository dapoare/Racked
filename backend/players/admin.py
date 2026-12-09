from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import UserChangeForm, UserCreationForm

from .models import Match, User


class CreateForm(UserCreationForm):
    class Meta:
        model = User
        fields = ('email', 'name')


class ChangeForm(UserChangeForm):
    class Meta:
        model = User
        fields = '__all__'


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    filter_horizontal = ('user_permissions',)
    form, add_form = ChangeForm, CreateForm
    list_display = ('name', 'email', 'rating', 'online_played', 'online_won', 'bot_played', 'best_break', 'is_active', 'date_joined')
    list_filter = ('is_active', 'is_staff')
    search_fields = ('name', 'email')
    ordering = ('-date_joined',)
    readonly_fields = ('google_sub', 'date_joined', 'last_login')
    fieldsets = (
        (None, {'fields': ('email', 'password', 'google_sub')}),
        ('Player', {'fields': ('name', 'avatar', 'cue', 'theme')}),
        ('Record', {'fields': ('rating', 'peak_rating', 'online_played', 'online_won', 'frames_won', 'frames_lost',
                               'best_break', 'bot_played', 'bot_won')}),
        ('Access', {'fields': ('is_active', 'is_staff', 'is_superuser', 'user_permissions')}),
        ('Dates', {'fields': ('date_joined', 'last_login')}),
    )
    add_fieldsets = ((None, {'classes': ('wide',), 'fields': ('email', 'name', 'password1', 'password2')}),)


@admin.register(Match)
class MatchAdmin(admin.ModelAdmin):
    list_display = ('__str__', 'mode', 'best_of', 'forfeit', 'played_at')
    list_filter = ('mode', 'forfeit', 'bot_level')
    search_fields = ('player1__name', 'player2__name', 'relay_ref')
    raw_id_fields = ('player1', 'player2')
    date_hierarchy = 'played_at'


# Keep the admin to what matters for RACKED: players and matches.
from django.contrib.auth.models import Group  # noqa: E402
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken  # noqa: E402

for model in (Group, BlacklistedToken, OutstandingToken):
    if admin.site.is_registered(model):
        admin.site.unregister(model)
