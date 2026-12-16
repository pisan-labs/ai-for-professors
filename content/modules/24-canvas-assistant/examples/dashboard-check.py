# My probes of the dashboard Claude wrote in dashboard.json (turn 3, with turn 2's other files), run on 16 December 2026
# with Flask 3.1.3 and Authlib 1.9.12 from its requirements.txt. Google and Canvas are stand-ins: no real sign-in, no network.
# Claude's files were used unchanged. The output follows at the end.

# Probes of the dashboard Claude wrote for module 24 (dashboard.json, turn 3), with Flask's test client.
# Google and Canvas are replaced by stand-ins, so nothing leaves this machine.
import os, sys, importlib
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'app'))
os.environ.update({
    'CANVAS_TOKEN': 'fake-canvas-token', 'CANVAS_BASE_URL': 'https://canvas.example.edu',
    'GOOGLE_CLIENT_ID': 'fake.apps.googleusercontent.com', 'GOOGLE_CLIENT_SECRET': 'fake-secret',
    'ALLOWED_EMAILS': 'a.example@example.edu', 'FLASK_SECRET_KEY': 'x' * 48, 'LOCAL_DEV': 'true',
})
results = []
def check(ok, what):
    results.append(ok)
    print(('ok   ' if ok else 'FAIL ') + what)

# 0. An empty allowlist must stop the app from starting.
os.environ['ALLOWED_EMAILS'] = ' , '
try:
    importlib.import_module('app'); check(False, 'an empty allowlist stops the app from starting')
except RuntimeError:
    check(True, 'an empty allowlist stops the app from starting')
sys.modules.pop('app', None)
os.environ['ALLOWED_EMAILS'] = 'a.example@example.edu'
import app as dash

# Canvas stand-in: one course, one assignment; record that it was called.
calls = []
class FakeCanvas:
    def courses(self): calls.append('courses'); return [{'id': 1, 'name': 'FICT 230', 'course_code': 'FICT 230'}]
    def assignments(self, cid): calls.append('assignments'); return [{'id': 7, 'name': 'Lab 1', 'published': True, 'due_at': None, 'points_possible': 10}]
    def submission_summary(self, cid): calls.append('summary'); return []
    def __getattr__(self, name): calls.append(name); return lambda *a, **k: []
dash.canvas = FakeCanvas()
c = dash.app.test_client()

# 1. Not signed in: every page goes to the login page, and Canvas is never asked.
for path in ['/', '/courses/1', '/courses/1/assignments/7', '/courses/1/announcement', '/nope', '/static/app.css', '/favicon.ico']:
    r = c.get(path)
    check(r.status_code in (301, 302) and '/login' in r.headers.get('Location', ''), f'not signed in: {path} redirects to /login ({r.status_code})')
check(calls == [], 'not signed in: Canvas was never called')

# 2. The callback with Google's answer replaced: a stranger, an unverified address, then the right person.
def callback_as(claims):
    with c.session_transaction() as s:
        s.clear(); s['oidc_nonce'] = 'n'
    dash.oauth.google.authorize_access_token = lambda *a, **k: {'id_token': 'x'}
    dash.oauth.google.parse_id_token = lambda token, nonce=None: claims
    return c.get('/auth/callback?code=x&state=y')
r = callback_as({'email': 'stranger@example.com', 'email_verified': True})
check(r.status_code == 403 and b'Not authorized' in r.data, 'a stranger Google vouches for gets 403 Not authorized')
check(c.get('/').status_code == 302, 'and still cannot reach the dashboard')
r = callback_as({'email': 'a.example@example.edu', 'email_verified': False})
check(r.status_code == 403, 'an allowed address that Google has not verified gets 403')
check(c.get('/').status_code == 302, 'and still cannot reach the dashboard')
r = callback_as({'email': 'A.Example@Example.edu', 'email_verified': True})
check(r.status_code == 302 and r.headers['Location'].endswith('/'), 'the allowed address (any capitals), verified, is signed in')
r = c.get('/')
check(r.status_code == 200 and 'courses' in calls, 'and reaches the dashboard, which asks Canvas')
check(b'fake-canvas-token' not in r.data and b'fake-secret' not in r.data, 'no token or secret in the page')

# 3. Sign-out is a POST and clears the session.
check(c.get('/logout').status_code == 405, 'sign-out by a plain link is refused (POST only)')
c.post('/logout')
check(c.get('/').status_code == 302, 'after sign-out the dashboard redirects to /login')

# 4. A callback with no login in progress (no nonce) is refused.
with c.session_transaction() as s: s.clear()
check(c.get('/auth/callback?code=x&state=y').status_code == 400, 'a callback with no sign-in in progress is refused')

print(f"{sum(results)} of {len(results)} checks passed")

"""
Output:
ok   an empty allowlist stops the app from starting
ok   not signed in: / redirects to /login (302)
ok   not signed in: /courses/1 redirects to /login (302)
ok   not signed in: /courses/1/assignments/7 redirects to /login (302)
ok   not signed in: /courses/1/announcement redirects to /login (302)
ok   not signed in: /nope redirects to /login (302)
ok   not signed in: /static/app.css redirects to /login (302)
ok   not signed in: /favicon.ico redirects to /login (302)
ok   not signed in: Canvas was never called
ok   a stranger Google vouches for gets 403 Not authorized
ok   and still cannot reach the dashboard
ok   an allowed address that Google has not verified gets 403
ok   and still cannot reach the dashboard
ok   the allowed address (any capitals), verified, is signed in
ok   and reaches the dashboard, which asks Canvas
ok   no token or secret in the page
ok   sign-out by a plain link is refused (POST only)
ok   after sign-out the dashboard redirects to /login
ok   a callback with no sign-in in progress is refused
19 of 19 checks passed
"""
