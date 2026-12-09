"""Recording results: stats, ratings and match tickets."""
from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import F
from django.db.models.functions import Greatest

from .models import Match, User

TICKET_SALT = 'racked.match-ticket'
K_FACTOR = 32
NEW_PLAYER_K = 48  # moves faster for a player's first 10 ranked matches


# ---------- match tickets ----------
# A signed note saying "this connection is player N". The game hands it to the relay when it
# joins an online game; the relay hands both tickets back with the result. Nothing secret is
# inside, but it can't be forged or edited without DJANGO_SECRET_KEY.

def make_ticket(user: User) -> str:
    return signing.dumps({'u': user.pk}, salt=TICKET_SALT, compress=True)


def read_ticket(ticket: str) -> User | None:
    try:
        data = signing.loads(ticket, salt=TICKET_SALT, max_age=settings.MATCH_TICKET_MAX_AGE)
    except signing.BadSignature:  # includes SignatureExpired
        return None
    return User.objects.filter(pk=data.get('u'), is_active=True).first()


# ---------- ratings ----------

def expected(r_a: int, r_b: int) -> float:
    return 1 / (1 + 10 ** ((r_b - r_a) / 400))


def rating_changes(winner: User, loser: User, margin: float = 1.0) -> tuple[int, int]:
    """Elo with a small bonus for winning by more frames. Returns (winner gain, loser loss as a negative)."""
    k_w = NEW_PLAYER_K if winner.online_played < 10 else K_FACTOR
    k_l = NEW_PLAYER_K if loser.online_played < 10 else K_FACTOR
    e = expected(winner.rating, loser.rating)
    scale = 1 + 0.25 * max(0.0, min(1.0, margin))
    gain = max(1, round(k_w * (1 - e) * scale))
    loss = -max(1, round(k_l * (1 - e) * scale))
    return gain, loss


# ---------- recording ----------

def _apply_stats(user_id: int, *, won: bool, frames_for: int, frames_against: int, high_break: int, online: bool, rating_delta: int = 0):
    updates = {
        'frames_won': F('frames_won') + frames_for,
        'frames_lost': F('frames_lost') + frames_against,
        'best_break': Greatest(F('best_break'), high_break),
    }
    if online:
        updates.update(online_played=F('online_played') + 1, rating=F('rating') + rating_delta)
        if won:
            updates['online_won'] = F('online_won') + 1
    else:
        updates['bot_played'] = F('bot_played') + 1
        if won:
            updates['bot_won'] = F('bot_won') + 1
    User.objects.filter(pk=user_id).update(**updates)
    if online and rating_delta > 0:
        User.objects.filter(pk=user_id, peak_rating__lt=F('rating')).update(peak_rating=F('rating'))


@transaction.atomic
def record_bot_match(user: User, *, level: str, best_of: int, frames: tuple[int, int], high_break: int) -> Match:
    won = frames[0] > frames[1]
    match = Match.objects.create(
        mode=Match.BOT, player1=user, bot_level=level, best_of=best_of,
        frames1=frames[0], frames2=frames[1], winner=0 if won else 1, high_break1=high_break,
    )
    _apply_stats(user.pk, won=won, frames_for=frames[0], frames_against=frames[1], high_break=high_break, online=False)
    return match


@transaction.atomic
def record_online_match(*, ref: str, players: tuple[User, User], best_of: int, frames: tuple[int, int],
                        high_breaks: tuple[int, int], winner: int, forfeit: bool) -> tuple[Match, bool]:
    """Saves a finished online match once. Returns (match, created)."""
    existing = Match.objects.filter(relay_ref=ref).first()
    if existing:
        return existing, False
    # Lock both rows so two results finishing at once can't use stale ratings.
    locked = {u.pk: u for u in User.objects.select_for_update().filter(pk__in=[players[0].pk, players[1].pk])}
    p = (locked[players[0].pk], locked[players[1].pk])
    w, l = p[winner], p[1 - winner]
    need = best_of // 2 + 1
    margin = 1.0 if forfeit else (frames[winner] - frames[1 - winner]) / need
    gain, loss = rating_changes(w, l, margin)
    changes = [0, 0]
    changes[winner], changes[1 - winner] = gain, loss
    match = Match.objects.create(
        mode=Match.ONLINE, player1=p[0], player2=p[1], best_of=best_of, frames1=frames[0], frames2=frames[1],
        winner=winner, high_break1=high_breaks[0], high_break2=high_breaks[1], forfeit=forfeit,
        rating_change1=changes[0], rating_change2=changes[1], relay_ref=ref,
    )
    for i in (0, 1):
        _apply_stats(p[i].pk, won=i == winner, frames_for=frames[i], frames_against=frames[1 - i],
                     high_break=high_breaks[i], online=True, rating_delta=changes[i])
    return match, True
