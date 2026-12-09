from unittest import mock

from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase

from . import services
from .models import Match, User

PW = 'cue-ball-147!'


class Base(APITestCase):
    def setUp(self):
        cache.clear()  # throttles

    def register(self, email='sam@example.com', name='Sam', **extra):
        return self.client.post('/api/auth/register', {'email': email, 'password': PW, 'name': name, **extra}, format='json')

    def auth(self, resp):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {resp.data["access"]}')


class AccountTests(Base):
    def test_register_login_and_profile(self):
        r = self.register(avatar=3, cue='neon')
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data['user']['name'], 'Sam')
        self.assertEqual(r.data['user']['avatar'], 3)
        self.assertEqual(r.data['user']['rating'], 1200)
        self.assertIn('refresh', r.data)

        r = self.client.post('/api/auth/login', {'email': 'SAM@example.com', 'password': PW}, format='json')
        self.assertEqual(r.status_code, 200)
        self.auth(r)
        r = self.client.get('/api/me')
        self.assertEqual(r.data['email'], 'sam@example.com')
        self.assertTrue(r.data['has_password'])

        r = self.client.patch('/api/me', {'name': 'Sammy', 'theme': 'royal', 'rating': 3000}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual((r.data['name'], r.data['theme'], r.data['rating']), ('Sammy', 'royal', 1200))  # rating is read-only

    def test_wrong_password_and_validation(self):
        self.register()
        r = self.client.post('/api/auth/login', {'email': 'sam@example.com', 'password': 'nope'}, format='json')
        self.assertEqual(r.status_code, 401)
        r = self.register(email='SAM@example.com', name='Other')
        self.assertIn('email', r.data)
        r = self.register(email='b@example.com', name='sAm')
        self.assertEqual(r.data['name'], ['That name is taken.'])
        r = self.register(email='c@example.com', name='bad<name>')
        self.assertIn('name', r.data)
        r = self.client.post('/api/auth/register', {'email': 'd@example.com', 'password': '12345678', 'name': 'Dee'}, format='json')
        self.assertIn('password', r.data)
        r = self.register(email='e@example.com', name='Eve', avatar=99)
        self.assertIn('avatar', r.data)

    def test_name_available(self):
        self.register()
        self.assertFalse(self.client.get('/api/auth/name-available', {'name': 'SAM'}).data['available'])
        self.assertTrue(self.client.get('/api/auth/name-available', {'name': 'Kemi'}).data['available'])
        self.assertFalse(self.client.get('/api/auth/name-available', {'name': 'x'}).data['available'])

    def test_refresh_rotates_and_logout_revokes(self):
        r = self.register()
        old = r.data['refresh']
        r2 = self.client.post('/api/auth/refresh', {'refresh': old}, format='json')
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(self.client.post('/api/auth/refresh', {'refresh': old}, format='json').status_code, 401)  # used once
        new = r2.data['refresh']
        self.client.post('/api/auth/logout', {'refresh': new}, format='json')
        self.assertEqual(self.client.post('/api/auth/refresh', {'refresh': new}, format='json').status_code, 401)

    def test_change_password_and_delete(self):
        self.auth(self.register())
        r = self.client.post('/api/me/password', {'current': 'wrong', 'new': 'another-good-pass9'}, format='json')
        self.assertIn('current', r.data)
        r = self.client.post('/api/me/password', {'current': PW, 'new': 'another-good-pass9'}, format='json')
        self.assertEqual(r.status_code, 200)
        self.auth(r)
        r = self.client.delete('/api/me', {'password': 'another-good-pass9', 'confirm': 'nope'}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.client.delete('/api/me', {'password': 'another-good-pass9', 'confirm': 'DELETE'}, format='json')
        self.assertEqual(r.status_code, 204)
        self.assertFalse(User.objects.exists())

    def test_needs_login(self):
        self.assertEqual(self.client.get('/api/me').status_code, 401)
        self.assertEqual(self.client.post('/api/matches/bot', {}, format='json').status_code, 401)

    @override_settings(GOOGLE_CLIENT_IDS=['web-client'])
    def test_google_new_and_linking(self):
        claims = {'sub': 'g-1', 'email': 'kemi@example.com', 'email_verified': True, 'given_name': 'Kemi'}
        with mock.patch('players.views._verify_google', return_value=claims):
            r = self.client.post('/api/auth/google', {'credential': 'x'}, format='json')
            self.assertEqual(r.status_code, 201, r.data)
            self.assertEqual(r.data['user']['name'], 'Kemi')
            self.assertFalse(r.data['user']['has_password'])
            self.assertEqual(self.client.post('/api/auth/google', {'credential': 'x'}, format='json').status_code, 200)
        self.assertEqual(User.objects.count(), 1)
        # existing password account with the same email gets linked, not duplicated
        self.register(email='sam@example.com', name='Sam')
        with mock.patch('players.views._verify_google', return_value={**claims, 'sub': 'g-2', 'email': 'sam@example.com', 'given_name': 'Kemi'}):
            r = self.client.post('/api/auth/google', {'credential': 'x'}, format='json')
        self.assertEqual(r.data['user']['name'], 'Sam')
        self.assertTrue(r.data['user']['google_linked'])
        # a new Google player whose name is taken gets a free variant
        with mock.patch('players.views._verify_google', return_value={**claims, 'sub': 'g-3', 'email': 'k2@example.com'}):
            r = self.client.post('/api/auth/google', {'credential': 'x'}, format='json')
        self.assertEqual(r.data['user']['name'], 'Kemi2')

    def test_google_off_without_client_id(self):
        r = self.client.post('/api/auth/google', {'credential': 'x'}, format='json')
        self.assertEqual(r.status_code, 503)


@override_settings(RELAY_SECRET='relay-test-secret')
class MatchTests(Base):
    def setUp(self):
        super().setUp()
        self.a = self.register('a@example.com', 'Alpha')
        self.b = self.register('b@example.com', 'Bravo')

    def ticket(self, session):
        self.auth(session)
        r = self.client.post('/api/matches/ticket')
        self.client.credentials()
        return r.data['ticket']

    def report(self, secret='relay-test-secret', **body):
        return self.client.post('/api/matches/online', body, format='json', HTTP_X_RELAY_SECRET=secret)

    def test_bot_result(self):
        self.auth(self.a)
        r = self.client.post('/api/matches/bot', {'level': 'hard', 'best_of': 3, 'frames': [2, 1], 'high_break': 54}, format='json')
        self.assertEqual(r.status_code, 201, r.data)
        u = r.data['user']
        self.assertEqual((u['bot_played'], u['bot_won'], u['frames_won'], u['frames_lost'], u['best_break'], u['rating']),
                         (1, 1, 2, 1, 54, 1200))
        bad = self.client.post('/api/matches/bot', {'level': 'hard', 'best_of': 3, 'frames': [3, 0]}, format='json')
        self.assertEqual(bad.status_code, 400)
        bad = self.client.post('/api/matches/bot', {'level': 'hard', 'best_of': 3, 'frames': [1, 1]}, format='json')
        self.assertEqual(bad.status_code, 400)  # unfinished
        self.assertEqual(len(self.client.get('/api/me/matches').data), 1)

    def test_online_result_updates_ratings_once(self):
        ta, tb = self.ticket(self.a), self.ticket(self.b)
        body = dict(ref='room-1', tickets=[ta, tb], best_of=3, frames=[1, 2], high_breaks=[30, 71], winner=1)
        self.assertEqual(self.report(secret='wrong', **body).status_code, 403)
        r = self.report(**body)
        self.assertEqual(r.status_code, 201, r.data)
        a, b = User.objects.get(name='Alpha'), User.objects.get(name='Bravo')
        self.assertGreater(b.rating, 1200)
        self.assertLess(a.rating, 1200)
        self.assertEqual(b.peak_rating, b.rating)
        self.assertEqual((b.online_played, b.online_won, b.best_break, a.online_won), (1, 1, 71, 0))
        # the relay retrying the same report changes nothing
        r = self.report(**body)
        self.assertEqual((r.status_code, r.data['recorded']), (200, False))
        self.assertEqual(User.objects.get(name='Bravo').rating, b.rating)
        self.assertEqual(Match.objects.count(), 1)

    def test_online_guest_forfeit_and_bad_scores(self):
        ta, tb = self.ticket(self.a), self.ticket(self.b)
        r = self.report(ref='g', tickets=[ta, 'not-a-ticket'], best_of=3, frames=[2, 0], winner=0)
        self.assertFalse(r.data['recorded'])
        r = self.report(ref='same', tickets=[ta, ta], best_of=3, frames=[2, 0], winner=0)
        self.assertFalse(r.data['recorded'])
        r = self.report(ref='bad', tickets=[ta, tb], best_of=3, frames=[1, 2], winner=0)
        self.assertEqual(r.status_code, 400)
        r = self.report(ref='ff', tickets=[ta, tb], best_of=5, frames=[0, 1], winner=0, forfeit=True)
        self.assertEqual(r.status_code, 201, r.data)
        self.assertTrue(r.data['match']['forfeit'])

    def test_leaderboard_and_public_profile(self):
        ta, tb = self.ticket(self.a), self.ticket(self.b)
        self.report(ref='m1', tickets=[ta, tb], best_of=1, frames=[1, 0], winner=0)
        self.register('c@example.com', 'Charlie')  # hasn't played online: not listed
        r = self.client.get('/api/leaderboard')
        self.assertEqual([p['name'] for p in r.data['players']], ['Alpha', 'Bravo'])
        self.assertEqual(r.data['players'][0]['rank'], 1)
        self.assertNotIn('email', r.data['players'][0])
        self.auth(self.b)
        self.assertEqual(self.client.get('/api/leaderboard').data['me']['rank'], 2)
        pid = r.data['players'][0]['id']
        self.assertEqual(self.client.get(f'/api/players/{pid}').data['name'], 'Alpha')
        self.assertEqual(len(self.client.get(f'/api/players/{pid}/matches').data), 1)

    def test_rating_maths(self):
        a, b = User(rating=1200, online_played=20), User(rating=1200, online_played=20)
        self.assertEqual(services.rating_changes(a, b, 0), (16, -16))
        strong, weak = User(rating=1600, online_played=20), User(rating=1200, online_played=20)
        gain, _ = services.rating_changes(strong, weak, 0)
        upset, _ = services.rating_changes(weak, strong, 0)
        self.assertLess(gain, 4)
        self.assertGreater(upset, 28)

    def test_expired_ticket_is_ignored(self):
        ta, tb = self.ticket(self.a), self.ticket(self.b)
        with override_settings(MATCH_TICKET_MAX_AGE=-1):
            r = self.report(ref='old', tickets=[ta, tb], best_of=1, frames=[1, 0], winner=0)
        self.assertFalse(r.data['recorded'])
