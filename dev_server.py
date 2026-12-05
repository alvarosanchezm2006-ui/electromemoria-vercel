# -*- coding: utf-8 -*-
"""Servidor local de desarrollo para probar electromemoria-vercel (emula Vercel)."""
import os
import mimetypes
from http.server import HTTPServer
from urllib.parse import urlparse
from api.index import handler as ApiHandler

ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(ROOT, "public")


class DevHandler(ApiHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            return super().do_GET()

        rel = parsed.path.lstrip("/") or "index.html"
        target = os.path.normpath(os.path.join(PUBLIC, rel))
        if not target.startswith(PUBLIC) or not os.path.isfile(target):
            target = os.path.join(PUBLIC, "index.html")

        mime, _ = mimetypes.guess_type(target)
        with open(target, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    port = 8085
    print(f"ElectroMemoria Vercel Dev Server en http://127.0.0.1:{port}")
    HTTPServer(("127.0.0.1", port), DevHandler).serve_forever()
