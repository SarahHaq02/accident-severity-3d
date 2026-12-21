"""Small web server for the website folder: python web_server.py 8000
The page opens about 40 files at once. Python's ready-made server can refuse some of them, so this one lets more wait in line."""
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"


class Server(ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass                        # the browser closed a connection early: not a problem


class Files(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
                      ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".woff2": "font/woff2"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")       # a changed file is always shown
        super().end_headers()

    def log_message(self, *args):
        pass


def start(port):
    server = Server(("127.0.0.1", port), partial(Files, directory=str(WEB)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


if __name__ == "__main__":
    start(int(sys.argv[1]) if len(sys.argv) > 1 else 8000)[1].join()
