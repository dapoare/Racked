from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import serializers

from .models import AVATAR_COUNT, BOT_LEVELS, CUES, NAME_MAX, NAME_MIN, THEMES, Match, User, name_chars


def check_password(password: str, user: User, field: str):
    try:
        password_validation.validate_password(password, user)
    except DjangoValidationError as e:
        raise serializers.ValidationError({field: list(e.messages)})


def clean_name(value: str, instance: User | None = None) -> str:
    value = ' '.join(value.split())
    if len(value) < NAME_MIN:
        raise serializers.ValidationError(f'At least {NAME_MIN} characters.')
    if len(value) > NAME_MAX:
        raise serializers.ValidationError(f'At most {NAME_MAX} characters.')
    try:
        name_chars(value)
    except DjangoValidationError:
        raise serializers.ValidationError('Letters, numbers, spaces, . - _ only.')
    taken = User.objects.filter(name__iexact=value)
    if instance:
        taken = taken.exclude(pk=instance.pk)
    if taken.exists():
        raise serializers.ValidationError('That name is taken.')
    return value


class PublicPlayerSerializer(serializers.ModelSerializer):
    """What anyone can see about a player."""
    win_rate = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'name', 'avatar', 'cue', 'rating', 'peak_rating', 'online_played', 'online_won',
                  'win_rate', 'frames_won', 'frames_lost', 'best_break', 'bot_played', 'bot_won', 'date_joined']

    def get_win_rate(self, u: User):
        return round(u.online_won / u.online_played, 3) if u.online_played else None


class MeSerializer(PublicPlayerSerializer):
    """The signed-in player's own profile. Name, avatar, cue and table are editable."""
    has_password = serializers.SerializerMethodField()
    google_linked = serializers.SerializerMethodField()

    class Meta(PublicPlayerSerializer.Meta):
        fields = PublicPlayerSerializer.Meta.fields + ['email', 'theme', 'has_password', 'google_linked']
        read_only_fields = [f for f in PublicPlayerSerializer.Meta.fields if f not in ('name', 'avatar', 'cue')] + [
            'email', 'has_password', 'google_linked']

    def get_has_password(self, u: User):
        return u.has_usable_password()

    def get_google_linked(self, u: User):
        return bool(u.google_sub)

    def validate_name(self, v):
        return clean_name(v, self.instance)


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    name = serializers.CharField(max_length=40)
    avatar = serializers.IntegerField(min_value=0, max_value=AVATAR_COUNT - 1, default=0)
    cue = serializers.ChoiceField(choices=CUES, default='classic')
    theme = serializers.ChoiceField(choices=THEMES, default='classic')

    def validate_email(self, v):
        v = v.strip().lower()
        if User.objects.filter(email__iexact=v).exists():
            raise serializers.ValidationError('An account with this email already exists. Log in instead.')
        return v

    def validate_name(self, v):
        return clean_name(v)

    def validate(self, data):
        check_password(data['password'], User(email=data['email'], name=data['name']), 'password')
        return data

    def create(self, data):
        return User.objects.create_user(**data)


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class GoogleSerializer(serializers.Serializer):
    credential = serializers.CharField(help_text='The ID token from Google Sign-In.')
    # Used only when this Google account is new to RACKED:
    name = serializers.CharField(max_length=40, required=False)
    avatar = serializers.IntegerField(min_value=0, max_value=AVATAR_COUNT - 1, required=False)


class PasswordSerializer(serializers.Serializer):
    current = serializers.CharField(write_only=True, trim_whitespace=False, required=False, allow_blank=True)
    new = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, data):
        user: User = self.context['request'].user
        # Google-only accounts can add a password without one; others must give the current one.
        if user.has_usable_password() and not user.check_password(data.get('current') or ''):
            raise serializers.ValidationError({'current': 'That is not your current password.'})
        check_password(data['new'], user, 'new')
        return data


class DeleteAccountSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False, required=False, allow_blank=True)
    confirm = serializers.CharField(help_text='Type DELETE to confirm.')

    def validate(self, data):
        user: User = self.context['request'].user
        if data['confirm'] != 'DELETE':
            raise serializers.ValidationError({'confirm': 'Type DELETE to confirm.'})
        if user.has_usable_password() and not user.check_password(data.get('password') or ''):
            raise serializers.ValidationError({'password': 'That is not your password.'})
        return data


def _frames_check(best_of: int, frames: list[int], *, complete: bool):
    need = best_of // 2 + 1
    if best_of % 2 == 0:
        raise serializers.ValidationError({'best_of': 'Must be an odd number.'})
    if sum(frames) > best_of or max(frames) > need:
        raise serializers.ValidationError({'frames': f'Impossible score for best of {best_of}.'})
    if complete and max(frames) != need:
        raise serializers.ValidationError({'frames': f'The winner needs {need} frames.'})


class BotResultSerializer(serializers.Serializer):
    level = serializers.ChoiceField(choices=BOT_LEVELS)
    best_of = serializers.IntegerField(min_value=1, max_value=35)
    frames = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=18), min_length=2, max_length=2,
                                   help_text='[your frames, bot frames]')
    high_break = serializers.IntegerField(min_value=0, max_value=147, default=0)

    def validate(self, data):
        _frames_check(data['best_of'], data['frames'], complete=True)
        return data


class OnlineResultSerializer(serializers.Serializer):
    """Sent by the game server (relay) when an online match ends."""
    ref = serializers.CharField(max_length=64)
    tickets = serializers.ListField(child=serializers.CharField(max_length=400), min_length=2, max_length=2)
    best_of = serializers.IntegerField(min_value=1, max_value=35)
    frames = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=18), min_length=2, max_length=2)
    high_breaks = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=147), min_length=2,
                                        max_length=2, default=[0, 0])
    winner = serializers.IntegerField(min_value=0, max_value=1)
    forfeit = serializers.BooleanField(default=False)

    def validate(self, data):
        _frames_check(data['best_of'], data['frames'], complete=not data['forfeit'])
        f, w = data['frames'], data['winner']
        if not data['forfeit'] and f[w] < f[1 - w]:
            raise serializers.ValidationError({'winner': 'The winner must have more frames.'})
        return data


class MatchSerializer(serializers.ModelSerializer):
    player1 = serializers.SerializerMethodField()
    player2 = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = ['id', 'mode', 'player1', 'player2', 'bot_level', 'best_of', 'frames1', 'frames2', 'winner',
                  'high_break1', 'high_break2', 'forfeit', 'rating_change1', 'rating_change2', 'played_at']

    @staticmethod
    def _p(u):
        return {'id': u.pk, 'name': u.name, 'avatar': u.avatar} if u else None

    def get_player1(self, m):
        return self._p(m.player1)

    def get_player2(self, m):
        return self._p(m.player2)


def matches_for(user: User):
    return Match.objects.filter(Q(player1=user) | Q(player2=user)).select_related('player1', 'player2')
