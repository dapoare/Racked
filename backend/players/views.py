import hmac
import logging
import secrets

from django.conf import settings
from django.contrib.auth import authenticate
from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import generics, permissions, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from . import services
from .models import User
from .serializers import (BotResultSerializer, DeleteAccountSerializer, GoogleSerializer, LoginSerializer,
                          MatchSerializer, MeSerializer, OnlineResultSerializer, PasswordSerializer,
                          PublicPlayerSerializer, RegisterSerializer, clean_name, matches_for)

log = logging.getLogger(__name__)


def session(user: User, code=status.HTTP_200_OK, **extra):
    """The reply to every successful sign-in: tokens plus the player's profile."""
    refresh = RefreshToken.for_user(user)
    return Response({'access': str(refresh.access_token), 'refresh': str(refresh), 'user': MeSerializer(user).data, **extra},
                    status=code)


class AuthView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'


class Register(AuthView):
    def post(self, request):
        s = RegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            user = s.save()
        except IntegrityError:  # two sign-ups racing for the same email or name
            raise ValidationError({'detail': 'That email or name was just taken. Try another.'})
        return session(user, status.HTTP_201_CREATED)


class Login(AuthView):
    def post(self, request):
        s = LoginSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = authenticate(request, email=s.validated_data['email'].strip().lower(), password=s.validated_data['password'])
        if not user:
            return Response({'detail': 'Wrong email or password.'}, status=status.HTTP_401_UNAUTHORIZED)
        return session(user)


def _verify_google(credential: str) -> dict:
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token
    for client_id in settings.GOOGLE_CLIENT_IDS:
        try:
            return id_token.verify_oauth2_token(credential, google_requests.Request(), client_id)
        except ValueError:
            continue
    raise ValidationError({'credential': 'Google sign-in failed. Try again.'})


def _free_name(wanted: str) -> str:
    """A unique player name based on the one wanted, e.g. 'Sam' -> 'Sam2'."""
    base = ''.join(c for c in wanted if c.isalnum() or c in ' ._-').strip()[:13] or 'Player'
    if len(base) < 2:
        base = f'{base}Player'[:13]
    name, n = base, 1
    while User.objects.filter(name__iexact=name).exists():
        n += 1
        name = f'{base}{n}' if n < 1000 else f'{base[:9]}{secrets.randbelow(10**6)}'
    return name


class GoogleLogin(AuthView):
    def post(self, request):
        if not settings.GOOGLE_CLIENT_IDS:
            return Response({'detail': 'Google sign-in is not set up yet.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        s = GoogleSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        info = _verify_google(s.validated_data['credential'])
        if not info.get('email_verified'):
            raise ValidationError({'credential': 'Your Google email is not verified.'})
        sub, email = info['sub'], info['email'].lower()
        with transaction.atomic():
            user = User.objects.select_for_update().filter(google_sub=sub).first()
            if user:
                return session(user)
            # Same email as an existing password account: link Google to it.
            user = User.objects.select_for_update().filter(email__iexact=email).first()
            if user:
                user.google_sub = sub
                user.save(update_fields=['google_sub'])
                return session(user)
            wanted = s.validated_data.get('name') or info.get('given_name') or email.split('@')[0]
            try:
                name = clean_name(wanted)
            except ValidationError:
                name = _free_name(wanted)
            user = User.objects.create_user(email, None, name=name, avatar=s.validated_data.get('avatar', 0), google_sub=sub)
        return session(user, status.HTTP_201_CREATED, new=True)


class Refresh(AuthView):
    def post(self, request):
        try:
            token = RefreshToken(request.data.get('refresh', ''))
            user = User.objects.get(pk=token['user_id'], is_active=True)
            token.blacklist()
        except (TokenError, User.DoesNotExist, KeyError):
            return Response({'detail': 'Please log in again.'}, status=status.HTTP_401_UNAUTHORIZED)
        return session(user)


class Logout(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        try:
            RefreshToken(request.data.get('refresh', '')).blacklist()
        except TokenError:
            pass  # already invalid: logged out either way
        return Response(status=status.HTTP_204_NO_CONTENT)


class Me(generics.RetrieveUpdateAPIView):
    serializer_class = MeSerializer
    http_method_names = ['get', 'patch', 'delete']

    def get_object(self):
        return self.request.user

    def delete(self, request):
        s = DeleteAccountSerializer(data=request.data, context={'request': request})
        s.is_valid(raise_exception=True)
        request.user.delete()  # their matches stay, shown without a name
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePassword(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        s = PasswordSerializer(data=request.data, context={'request': request})
        s.is_valid(raise_exception=True)
        request.user.set_password(s.validated_data['new'])
        request.user.save(update_fields=['password'])
        return session(request.user)


class MyMatches(generics.ListAPIView):
    serializer_class = MatchSerializer

    def get_queryset(self):
        return matches_for(self.request.user)[:50]


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def name_available(request):
    try:
        clean_name(request.query_params.get('name', ''), request.user if request.user.is_authenticated else None)
    except ValidationError as e:
        return Response({'available': False, 'reason': e.detail[0] if isinstance(e.detail, list) else str(e.detail)})
    return Response({'available': True})


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def leaderboard(request):
    try:
        limit = max(1, min(100, int(request.query_params.get('limit', 50))))
    except ValueError:
        limit = 50
    top = User.objects.filter(is_active=True, online_played__gt=0).order_by('-rating', '-online_won', 'date_joined')[:limit]
    rows = [{'rank': i + 1, **PublicPlayerSerializer(u).data} for i, u in enumerate(top)]
    me = None
    if request.user.is_authenticated and request.user.online_played:
        u = request.user
        ahead = User.objects.filter(is_active=True, online_played__gt=0).filter(
            Q(rating__gt=u.rating) | Q(rating=u.rating, online_won__gt=u.online_won)).count()
        me = {'rank': ahead + 1, **PublicPlayerSerializer(u).data}
    return Response({'players': rows, 'me': me})


class PlayerDetail(generics.RetrieveAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = PublicPlayerSerializer
    queryset = User.objects.filter(is_active=True)


class PlayerMatches(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = MatchSerializer

    def get_queryset(self):
        user = generics.get_object_or_404(User, pk=self.kwargs['pk'], is_active=True)
        return matches_for(user)[:20]


class BotResult(APIView):
    """The game reports a finished match against the bot (unranked: counts for stats only)."""
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'report'

    def post(self, request):
        s = BotResultSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        match = services.record_bot_match(request.user, level=d['level'], best_of=d['best_of'],
                                          frames=tuple(d['frames']), high_break=d['high_break'])
        request.user.refresh_from_db()
        return Response({'match': MatchSerializer(match).data, 'user': MeSerializer(request.user).data},
                        status=status.HTTP_201_CREATED)


class MatchTicket(APIView):
    """A signed ticket the game hands to the relay when it starts or joins an online game."""

    def post(self, request):
        return Response({'ticket': services.make_ticket(request.user), 'expires_in': settings.MATCH_TICKET_MAX_AGE})


class OnlineResult(APIView):
    """Called only by the game server (relay.mjs) when an online match ends."""
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        given = request.headers.get('X-Relay-Secret', '')
        if not settings.RELAY_SECRET or not hmac.compare_digest(given, settings.RELAY_SECRET):
            return Response({'detail': 'Forbidden.'}, status=status.HTTP_403_FORBIDDEN)
        s = OnlineResultSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        players = [services.read_ticket(t) for t in d['tickets']]
        if not all(players):
            # A guest (not signed in) or an expired ticket: nothing to record, and that's fine.
            return Response({'recorded': False, 'reason': 'not both players are signed in'})
        if players[0].pk == players[1].pk:
            return Response({'recorded': False, 'reason': 'same account on both sides'})
        match, created = services.record_online_match(
            ref=d['ref'], players=(players[0], players[1]), best_of=d['best_of'], frames=tuple(d['frames']),
            high_breaks=tuple(d['high_breaks']), winner=d['winner'], forfeit=d['forfeit'])
        if created:
            log.info('online match %s recorded: %s', d['ref'], match)
        return Response({'recorded': created, 'match': MatchSerializer(match).data},
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def health(request):
    return Response({'ok': True, 'google': bool(settings.GOOGLE_CLIENT_IDS)})
