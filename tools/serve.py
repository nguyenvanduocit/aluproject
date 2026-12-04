#!/usr/bin/env python3
"""Phục vụ cả repo để xem mô hình:  python3 tools/serve.py [cổng]   (mặc định 8765)
Mở http://localhost:8765/viewer/?p=<dự án>   (không có ?p thì liệt kê dự án).
/projects.json do script này sinh từ projects/*/viewer.json."""
import http.server, json, os, sys, functools

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] == "/":
            self.send_response(302); self.send_header("Location", "/viewer/"); self.end_headers(); return
        if self.path.split("?")[0] == "/projects.json":
            pd = os.path.join(ROOT, "projects"); out = []
            for n in sorted(os.listdir(pd)):
                vj = os.path.join(pd, n, "viewer.json")
                if os.path.exists(vj): out.append({"id": n, "title": json.load(open(vj)).get("title", n), "built": os.path.exists(os.path.join(pd, n, "out"))})
            b = json.dumps(out).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"http://localhost:{port}/viewer/")
    http.server.ThreadingHTTPServer(("", port), functools.partial(H, directory=ROOT)).serve_forever()
