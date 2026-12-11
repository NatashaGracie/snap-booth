"""Run the photobooth locally:  python serve.py   then open http://localhost:8733

Same as `python -m http.server`, but tells the browser not to cache files,
so you always see the newest version after an update.
"""
import http.server
import os
import socketserver

PORT = 8733


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        super().end_headers()


os.chdir(os.path.dirname(os.path.abspath(__file__)))
socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", PORT), NoCacheHandler) as httpd:
    print(f"snap booth running at http://localhost:{PORT}  (Ctrl+C to stop)")
    httpd.serve_forever()
