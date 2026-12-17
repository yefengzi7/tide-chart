"""Loopback-only Tide chart and versioned workspace storage (standard library)."""
import argparse
import json
import sqlite3
import webbrowser
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DATABASE = ROOT / '.tide' / 'workspace.sqlite3'
FILES = {name: ROOT / name for name in (
    'index.html', 'style.css', 'studio.css', 'workspace.css', 'app.js', 'feed.js',
    'drawings.js', 'replay.js', 'workspace.js', 'demo.js',
    'vendor/lightweight-charts.standalone.production.js', 'vendor/NOTICE', 'vendor/LICENSE')}
TYPES = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript'}
MAX_BYTES = 3_000_000


def initialize(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute('''CREATE TABLE IF NOT EXISTS versions (
            rev INTEGER PRIMARY KEY, saved TEXT DEFAULT CURRENT_TIMESTAMP,
            payload TEXT NOT NULL)''')


def read(path):
    with closing(sqlite3.connect(path)) as db:
        row = db.execute('SELECT rev,payload FROM versions ORDER BY rev DESC LIMIT 1').fetchone()
        return dict(rev=row[0], state=json.loads(row[1])) if row else dict(rev=0, state=None)


def write(path, rev, state):
    payload = json.dumps(state, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        last = db.execute('SELECT rev,payload FROM versions ORDER BY rev DESC LIMIT 1').fetchone()
        if last and last[1] == payload:
            return last[0]
        if rev != (last[0] if last else 0):
            return None
        db.execute('INSERT INTO versions(rev,payload) VALUES(?,?)', (rev + 1, payload))
        db.execute('DELETE FROM versions WHERE rev <= ?', (rev + 1 - 50,))
        return rev + 1


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body, mime='application/json'):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        host = self.headers.get('Host')
        origin = self.headers.get('Origin')
        port = self.server.server_port
        return (host in (f'127.0.0.1:{port}', f'localhost:{port}')
                and origin in (None, f'http://{host}'))

    def do_GET(self):
        if not self.allowed():
            return self.send_error(403)
        name = urlsplit(self.path).path.lstrip('/') or 'index.html'
        if name == 'api/workspace':
            return self.reply(200, read(self.server.db))
        if name not in FILES:
            return self.send_error(404)
        path = FILES[name]
        self.reply(200, path.read_bytes(), TYPES.get(path.suffix, 'text/plain'))

    def do_POST(self):
        if not self.allowed() or self.headers.get('Content-Type') != 'application/json':
            return self.send_error(403)
        if self.path != '/api/workspace':
            return self.send_error(404)
        try:
            n = int(self.headers['Content-Length'])
            if not 0 < n <= MAX_BYTES:
                return self.send_error(413)
            data = json.loads(self.rfile.read(n))
            state = data['state']
            if state['version'] != 2 or not isinstance(state['items'], dict):
                return self.send_error(400)
            rev = write(self.server.db, data['rev'], state)
        except (ValueError, TypeError, KeyError, RecursionError):
            return self.send_error(400)
        self.reply(409 if rev is None else 200, {'rev': rev})


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    url = 'http://127.0.0.1:8792/'
    try:
        server = ThreadingHTTPServer(('127.0.0.1', 8792), Handler)
    except OSError:
        if args.open:
            webbrowser.open(url)
        raise
    initialize(DATABASE)
    server.db = DATABASE
    print('Tide', url)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
