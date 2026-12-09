"""The API lives under /api and the admin under /admin; the game server passes both straight through."""
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('players.urls')),
]
