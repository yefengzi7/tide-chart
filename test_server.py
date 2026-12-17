import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path

from server import Handler, ThreadingHTTPServer, initialize, read, write


class StorageTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / 'test.db'
        initialize(self.db)
        self.sample = dict(version=2, items={'BTC': [{'name': '周线支撑位'}]})

    def test_restart_and_conflict(self):
        self.assertEqual(write(self.db, 0, self.sample), 1)
        initialize(self.db)
        self.assertEqual(read(self.db), dict(rev=1, state=self.sample))
        self.assertIsNone(write(self.db, 0, dict(version=2, items={})))
        self.assertEqual(read(self.db)['state'], self.sample)

    def test_http(self):
        with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as httpd:
            httpd.db = self.db
            threading.Thread(target=httpd.serve_forever, daemon=True).start()
            try:
                def query(method, url, origin=None):
                    conn = http.client.HTTPConnection(*httpd.server_address)
                    headers = {'Content-Type': 'application/json'}
                    if origin:
                        headers['Origin'] = origin
                    body = json.dumps(dict(rev=0, state=self.sample)) if method == 'POST' else None
                    conn.request(method, url, body=body, headers=headers)
                    response = conn.getresponse()
                    data = response.read()
                    conn.close()
                    return response.status, data
                self.assertEqual(query('GET', '/../.tide/workspace.sqlite3')[0], 404)
                self.assertEqual(query('POST', '/api/workspace', 'https://example.org')[0], 403)
                self.assertEqual(query('POST', '/api/workspace')[0], 200)
                self.assertEqual(json.loads(query('GET','/api/workspace')[1])['state'], self.sample)
            finally:
                httpd.shutdown()


if __name__ == '__main__':
    unittest.main()
