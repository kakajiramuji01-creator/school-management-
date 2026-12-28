#!/usr/bin/env python3
"""Static server for the workspace:
- /                -> index.html (school-management app)
- /neon-rush.html  -> NEON RUSH game (live preview)
- /nexora.html     -> redirect to /neon-rush.html (old link compatibility)
- /download        -> download NEON RUSH as a ZIP file
"""
import io
import os
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 5173
GAME_FILE = 'neon-rush.html'
ZIP_NAME = 'neon-rush.zip'

class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def _send_file_attachment(self, filename, ctype, dl_name):
        target = os.path.join(ROOT, filename)
        if not os.path.exists(target):
            self.send_error(404, filename + ' not found')
            return
        with open(target, 'rb') as f:
            data = f.read()
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Disposition', 'attachment; filename="' + dl_name + '"')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _send_zip(self):
        target = os.path.join(ROOT, GAME_FILE)
        if not os.path.exists(target):
            self.send_error(404, GAME_FILE + ' not found')
            return
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
            zf.writestr(GAME_FILE, open(target, 'rb').read())
        data = buf.getvalue()
        self.send_response(200)
        self.send_header('Content-Type', 'application/zip')
        self.send_header('Content-Disposition', 'attachment; filename="' + ZIP_NAME + '"')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass  # client aborted; server stays healthy

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/download':
            self._send_zip()
            return
        if path == '/download-html':
            self._send_file_attachment(GAME_FILE, 'text/html; charset=utf-8', 'neon-rush.html')
            return
        if path == '/nexora.html':
            self.send_response(302)
            self.send_header('Location', '/neon-rush.html')
            self.end_headers()
            return
        super().do_GET()

    def do_HEAD(self):
        path = self.path.split('?')[0]
        if path == '/download':
            target = os.path.join(ROOT, GAME_FILE)
            if os.path.exists(target):
                self.send_response(200)
                self.send_header('Content-Type', 'application/zip')
                self.send_header('Content-Disposition', 'attachment; filename="' + ZIP_NAME + '"')
                self.end_headers()
                return
            self.send_error(404, GAME_FILE + ' not found')
            return
        if path == '/nexora.html':
            self.send_response(302)
            self.send_header('Location', '/neon-rush.html')
            self.end_headers()
            return
        super().do_HEAD()

    def log_message(self, fmt, *args):
        import sys
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

if __name__ == '__main__':
    ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()
