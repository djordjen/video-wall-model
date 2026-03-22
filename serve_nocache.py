"""Simple HTTP server with aggressive no-cache headers for development."""
import http.server
import socketserver
import sys
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def send_header(self, keyword, value):
        # Strip ETag and Last-Modified to prevent 304 responses
        if keyword.lower() in ('etag', 'last-modified'):
            return
        super().send_header(keyword, value)

    def do_GET(self):
        # Remove If-Modified-Since and If-None-Match from request to prevent 304
        if 'If-Modified-Since' in self.headers:
            del self.headers['If-Modified-Since']
        if 'If-None-Match' in self.headers:
            del self.headers['If-None-Match']
        # Serve the main app for root URL instead of directory listing
        if self.path == '/':
            self.path = '/video-wall-model.html'
        super().do_GET()

class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

port = int(sys.argv[1]) if len(sys.argv) > 1 else 3400
print(f'Serving on http://localhost:{port} (no-cache, threaded)')
ThreadedHTTPServer(('', port), NoCacheHandler).serve_forever()
