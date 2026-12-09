from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

# These mirror the game client (src/components/Onboard.tsx, src/game/avatars.ts, cues.ts, themes.ts).
NAME_MIN, NAME_MAX = 2, 16
AVATAR_COUNT = 12
CUES = ['classic', 'ebony', 'gold', 'neon', 'carbon', 'candy']
THEMES = ['classic', 'tournament', 'crimson', 'neon', 'royal', 'arctic', 'carbon', 'sunset']
BOT_LEVELS = ['easy', 'medium', 'hard']
START_RATING = 1200

name_chars = RegexValidator(r'^[\w .-]+$', 'Letters, numbers, spaces, . - _ only.')


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError('An email address is required.')
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()  # Google-only accounts
        user.full_clean(exclude=['password'])
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault('is_staff', True)
        extra.setdefault('is_superuser', True)
        extra.setdefault('name', 'Admin')
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    """A RACKED player. Signs in with email + password, or Google."""

    email = models.EmailField(unique=True)
    name = models.CharField(max_length=NAME_MAX, validators=[name_chars], help_text='Shown to other players. Unique, any case.')
    avatar = models.PositiveSmallIntegerField(default=0, validators=[MaxValueValidator(AVATAR_COUNT - 1)])
    cue = models.CharField(max_length=16, default='classic', choices=[(c, c) for c in CUES])
    theme = models.CharField(max_length=16, default='classic', choices=[(t, t) for t in THEMES])
    google_sub = models.CharField(max_length=64, unique=True, null=True, blank=True, editable=False)

    # Online (ranked) record
    rating = models.IntegerField(default=START_RATING)
    peak_rating = models.IntegerField(default=START_RATING)
    online_played = models.PositiveIntegerField(default=0)
    online_won = models.PositiveIntegerField(default=0)
    # Across online and bot matches
    frames_won = models.PositiveIntegerField(default=0)
    frames_lost = models.PositiveIntegerField(default=0)
    best_break = models.PositiveSmallIntegerField(default=0)
    # Against the bot (unranked)
    bot_played = models.PositiveIntegerField(default=0)
    bot_won = models.PositiveIntegerField(default=0)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    EMAIL_FIELD = 'email'
    REQUIRED_FIELDS = ['name']

    class Meta:
        verbose_name = 'player'
        constraints = [models.UniqueConstraint(Lower('name'), name='unique_player_name_ci')]
        indexes = [models.Index(fields=['-rating'], name='player_rating_idx')]

    def __str__(self):
        return f'{self.name} <{self.email}>'

    def clean(self):
        super().clean()
        self.email = (self.email or '').strip().lower()
        self.name = (self.name or '').strip()


class Match(models.Model):
    ONLINE, BOT = 'online', 'bot'

    mode = models.CharField(max_length=8, choices=[(ONLINE, 'Online'), (BOT, 'Bot')])
    # Online: player1 hosted, player2 joined. Bot: player1 is the human, player2 is empty.
    player1 = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name='matches_as_p1')
    player2 = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='matches_as_p2')
    bot_level = models.CharField(max_length=8, blank=True, choices=[(b, b) for b in BOT_LEVELS])
    best_of = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(35)])
    frames1 = models.PositiveSmallIntegerField(default=0)
    frames2 = models.PositiveSmallIntegerField(default=0)
    winner = models.PositiveSmallIntegerField(null=True, blank=True, help_text='0 = player 1, 1 = player 2 (or the bot)')
    high_break1 = models.PositiveSmallIntegerField(default=0)
    high_break2 = models.PositiveSmallIntegerField(default=0)
    forfeit = models.BooleanField(default=False, help_text='The loser left before the end.')
    rating_change1 = models.SmallIntegerField(default=0)
    rating_change2 = models.SmallIntegerField(default=0)
    # The relay's id for an online match, so a repeated report is ignored.
    relay_ref = models.CharField(max_length=64, unique=True, null=True, blank=True)
    played_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ['-played_at']
        verbose_name_plural = 'matches'

    def __str__(self):
        p2 = self.player2.name if self.player2 else f'{self.bot_level} bot' if self.mode == self.BOT else '?'
        p1 = self.player1.name if self.player1 else '?'
        return f'{p1} {self.frames1}-{self.frames2} {p2} ({self.mode})'
