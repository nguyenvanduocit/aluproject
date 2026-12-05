#!/usr/bin/env python3
"""Dựng thư viện ảnh các model tải về (models/vendor/<nguồn>/<món>/files/*.stp):
STEP -> GLB bằng SolidCraft, đo hộp bao, ghi gallery/index.json.  Xem: python3 tools/serve.py  rồi mở /viewer/gallery.html

    python3 tools/gallery.py          # chỉ làm lại món chưa có GLB hoặc STEP mới hơn GLB
    python3 tools/gallery.py --force  # làm lại hết

Mô tả từng món (tên, mã, ghi chú, bản vẽ) nằm ở models/vendor/<nguồn>/catalog.json.
gallery/ là đầu ra sinh ra, không commit."""
import glob, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import build                                   # dùng chung đường dẫn solidcraft-cli (SOLIDCRAFT_CLI hoặc tools/.tools)

VENDOR = os.path.join(ROOT, "models", "vendor"); OUT = os.path.join(ROOT, "gallery")

def measure(step):
    """Hộp bao (mm) và số body của một file STEP, nhập vào SolidCraft."""
    tmp = os.path.join(OUT, ".eval.json")
    r = subprocess.run([build.CLI, "eval", step, "--json-out", tmp, "--quiet"], capture_output=True, text=True)
    if r.returncode != 0: sys.exit(f"SolidCraft không đọc được {step}: {r.stderr[-300:]}")
    bodies = json.load(open(tmp))["bodies"]; os.remove(tmp)
    lo = [min(b["bbox"]["min"][i] for b in bodies) for i in range(3)]; hi = [max(b["bbox"]["max"][i] for b in bodies) for i in range(3)]
    return [round(h - l, 2) for l, h in zip(lo, hi)], len(bodies)

def main():
    force = "--force" in sys.argv
    build.ensure_cli(); os.makedirs(OUT, exist_ok=True)
    items = []
    for cat_path in sorted(glob.glob(os.path.join(VENDOR, "*", "catalog.json"))):
        src_dir = os.path.dirname(cat_path); src = os.path.basename(src_dir); cat = json.load(open(cat_path))
        for folder, meta in cat["items"].items():
            steps = [f for f in glob.glob(os.path.join(src_dir, folder, "files", "*")) if f.lower().endswith((".stp", ".step"))]
            if not steps: print(f"bỏ qua {folder}: không có file STEP"); continue
            step = steps[0]; iid = f"{src}-{folder}"; glb = os.path.join(OUT, iid + ".glb")
            if force or not os.path.exists(glb) or os.path.getmtime(glb) < os.path.getmtime(step):
                print(f"dựng {iid}…")
                r = subprocess.run([build.CLI, "run", step, "--out", glb, "--quiet"], capture_output=True, text=True)
                if r.returncode != 0: sys.exit(f"SolidCraft lỗi với {step}: {r.stderr[-300:]}")
            size, nbodies = measure(step)
            drawing = meta.get("drawing")
            items.append({"id": iid, "source": cat["source"], "source_url": cat.get("source_url"), "title": meta["title"], "code": meta.get("code", ""),
                          "kind": meta.get("kind", ""), "note": meta.get("note", ""), "warn": meta.get("warn", ""), "size_mm": size, "bodies": nbodies,
                          "glb": f"{iid}.glb", "step": os.path.relpath(step, ROOT),
                          "drawing": os.path.relpath(os.path.join(src_dir, drawing), ROOT) if drawing and os.path.exists(os.path.join(src_dir, drawing)) else None})
    json.dump(items, open(os.path.join(OUT, "index.json"), "w"), ensure_ascii=False, indent=1)
    print(f"XONG: {len(items)} model -> gallery/index.json")

if __name__ == "__main__":
    main()
