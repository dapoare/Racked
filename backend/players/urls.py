from django.urls import path

from . import views

urlpatterns = [
    path('health', views.health),
    # Sign-in
    path('auth/register', views.Register.as_view()),
    path('auth/login', views.Login.as_view()),
    path('auth/google', views.GoogleLogin.as_view()),
    path('auth/refresh', views.Refresh.as_view()),
    path('auth/logout', views.Logout.as_view()),
    path('auth/name-available', views.name_available),
    # The signed-in player
    path('me', views.Me.as_view()),
    path('me/password', views.ChangePassword.as_view()),
    path('me/matches', views.MyMatches.as_view()),
    # Everyone
    path('leaderboard', views.leaderboard),
    path('players/<int:pk>', views.PlayerDetail.as_view()),
    path('players/<int:pk>/matches', views.PlayerMatches.as_view()),
    # Results
    path('matches/bot', views.BotResult.as_view()),
    path('matches/ticket', views.MatchTicket.as_view()),
    path('matches/online', views.OnlineResult.as_view()),
]
