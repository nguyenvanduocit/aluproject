#!/usr/bin/env python3
"""Phục vụ cả repo để xem mô hình:  python3 tools/serve.py [cổng]   (mặc định 8765)
Mở http://localhost:8765/  (trang chủ: tab Projects và tab Vật liệu) hoặc http://localhost:8765/viewer/?p=<dự án>.
/projects.json do script này sinh từ projects/*/viewer.json."""
import http.server, json, os, sys, functools, re, time, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

SEL_FILE = os.path.join(ROOT, ".selection.json")   # lựa chọn hiện tại của viewer; hook Claude Code đọc file này
NAME_OK = re.compile(r"^[\w .:()+\-]{1,120}$")           # tên chi tiết/nhóm: chỉ chữ, số, khoảng trắng và vài dấu — không xuống dòng

def clean_selection(d):
    """Dựng lại lựa chọn từ dữ liệu trình duyệt gửi lên: chỉ giữ trường đã biết, tên phải khớp NAME_OK."""
    proj = d.get("project")
    if not isinstance(proj, str) or not os.path.exists(os.path.join(ROOT, "projects", os.path.basename(proj), "viewer.json")):
        return None
    kind = d.get("kind")
    if kind not in ("none", "group", "parts"): return None
    def nums(v):
        return [round(float(x), 1) for x in v[:3]] if isinstance(v, list) and len(v) == 3 else None
    parts = []
    for p in (d.get("parts") or [])[:200]:
        if isinstance(p, dict) and isinstance(p.get("name"), str) and NAME_OK.match(p["name"]):
            g = p.get("group")
            parts.append({"name": p["name"], "group": g if isinstance(g, str) and NAME_OK.match(g) else None,
                          "size_mm": nums(p.get("size_mm")), "center_mm": nums(p.get("center_mm"))})
    g = d.get("group")
    total = d.get("total")
    return {"project": os.path.basename(proj), "kind": kind,
            "group": g if isinstance(g, str) and NAME_OK.match(g) else None,
            "total": total if isinstance(total, int) and 0 <= total <= 100000 else len(parts),
            "parts": parts, "time": time.time()}

class H(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path.split("?")[0] != "/selection":
            self.send_error(404); return
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > 65536:
            self.send_error(413); return
        try: sel = clean_selection(json.loads(self.rfile.read(n)))
        except (ValueError, TypeError): sel = None
        if not sel:
            self.send_error(400); return
        fd, tmp = tempfile.mkstemp(dir=ROOT, prefix=".selection.", suffix=".tmp")
        with os.fdopen(fd, "w") as f: json.dump(sel, f, ensure_ascii=False)
        os.replace(tmp, SEL_FILE)
        self.send_response(204); self.end_headers()

    def do_GET(self):
        if self.path.split("?")[0] == "/.selection.json":
            self.send_error(404); return
        if self.path.split("?")[0] == "/":
            self.send_response(302); self.send_header("Location", "/viewer/home.html"); self.end_headers(); return
        if self.path.split("?")[0] == "/projects.json":
            pd = os.path.join(ROOT, "projects"); out = []
            for n in sorted(os.listdir(pd)):
                vj = os.path.join(pd, n, "viewer.json")
                if os.path.exists(vj):
                    cfg = json.load(open(vj))
                    out.append({"id": n, "title": cfg.get("title", n), "description": cfg.get("description", ""), "built": os.path.exists(os.path.join(pd, n, "out")),
                                "thumb": os.path.exists(os.path.join(pd, n, "thumb.png"))})
            b = json.dumps(out).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"http://localhost:{port}/viewer/")
    http.server.ThreadingHTTPServer(("", port), functools.partial(H, directory=ROOT)).serve_forever()
