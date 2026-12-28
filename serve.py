#!/usr/bin/env python3
"""Local preview: python3 serve.py [port], then open http://127.0.0.1:8000
On claude.ai the street files are uploads with addresses such as /_blob/<id>; here they come from streets/<id>.json."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
ROOT = Path(__file__).resolve().parent
class H(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = path.split('?')[0]
        if p.startswith('/_blob/'):
            i = p[7:]
            return str(ROOT / 'streets' / ((i if i.isalnum() else 'none') + '.json'))
        return super().translate_path(path)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); super().end_headers()
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
print(f'http://127.0.0.1:{port}')
ThreadingHTTPServer(('127.0.0.1', port), partial(H, directory=str(ROOT / 'site'))).serve_forever()
