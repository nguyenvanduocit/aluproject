#!/usr/bin/env python3
"""Dựng module dẫn động trong SolidCraft và kiểm tra.

    python3 cad/solidcraft/build.py            # dựng + va chạm + xuất STEP/GLB/DXF + so DXF cũ
    python3 cad/solidcraft/build.py --sweep    # thêm quét va chạm cả hành trình lái (chậm, ~8 phút)
    python3 cad/solidcraft/build.py --update-drawings   # ghi DXF mới vào drawings/ (bản phát hành cho tiệm cắt laser)

Xem mô hình: cd cad/solidcraft/preview && python3 -m http.server 8765   (mở http://localhost:8765)

Đầu ra trong cad/solidcraft/out/. Thoát mã 1 nếu có va chạm ngoài danh sách đã biết."""
import json, os, subprocess, sys, shutil, platform, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.join(HERE, "out"); TOOLS = os.path.join(HERE, ".tools")
VERSION = "0.54.1"                                  # ghim bản: dự án ra bản mới gần như mỗi ngày
CLI_DIR = os.path.join(TOOLS, f"solidcraft-cli-{VERSION}-macos-universal")
CLI = os.environ.get("SOLIDCRAFT_CLI") or os.path.join(CLI_DIR, "solidcraft-cli")

# Va chạm đã biết (không làm hỏng bản dựng):
KNOWN = [
    ({"SG-YOUYI", "GE"}, "nội bộ file STEP servo của hãng (vỏ và bánh răng chồng nhau)"),
    ({"pin_36V", "*screw*"}, "pin đè đầu vít M4 sau của servo (lỗi thiết kế, cần dịch pin hoặc đổi vít chìm)"),
]

def ensure_cli():
    if os.path.exists(CLI): return
    if platform.system() != "Darwin": sys.exit("Đặt SOLIDCRAFT_CLI trỏ tới solidcraft-cli (script chỉ tự tải bản macOS).")
    os.makedirs(TOOLS, exist_ok=True)
    asset = f"solidcraft-cli-{VERSION}-macos-universal.zip"
    print(f"Tải {asset} (~200 MB) bằng gh…")
    subprocess.run(["gh", "release", "download", f"v{VERSION}", "-R", "tangency-labs/solidcraft", "-p", asset, "-D", TOOLS, "--clobber"], check=True)
    subprocess.run(["unzip", "-q", "-o", os.path.join(TOOLS, asset), "-d", TOOLS], check=True)
    os.remove(os.path.join(TOOLS, asset))
    subprocess.run(["xattr", "-dr", "com.apple.quarantine", CLI_DIR], check=False)

def run(script, *extra):
    r = subprocess.run([CLI, "run", script, "--results", "--json-out", script + ".out", *extra], capture_output=True, text=True)
    out = json.load(open(script + ".out"))
    if r.returncode != 0 or isinstance(out, dict):
        err = out.get("error") if isinstance(out, dict) else r.stderr[-500:]
        sys.exit(f"SolidCraft lỗi: {err}")
    return out

def known(a, b, bodies_meta):
    for names, why in KNOWN:
        if names == {a, b}: return why
        if "*screw*" in names and "pin_36V" in (a, b):
            other = b if a == "pin_36V" else a
            if other.startswith("Body"): return why
    return None

def main():
    sweep = "--sweep" in sys.argv
    ensure_cli(); os.makedirs(OUT, exist_ok=True)
    import lib, stage3, plates, cmp_dxf
    # ---- 1) cụm module ----
    lib.cmds.clear(); stage3.build(); stage3.joints(); lib.add("joint.solve")
    script = os.path.join(OUT, "module.json"); lib.save(script)
    chk = json.load(open(script)); chk["commands"].append({"command": "inspect.interference", "params": {"budget_s": 500}})
    json.dump(chk, open(os.path.join(OUT, "module_check.json"), "w"))
    print("Dựng module + STEP + GLB…")
    run(script, "--out", os.path.join(OUT, "module.step"), "--out", os.path.join(OUT, "module.glb"), "--quiet")
    shutil.copy(os.path.join(OUT, "module.glb"), os.path.join(HERE, "preview", "assembly.glb"))
    print("Kiểm tra va chạm…")
    res = run(os.path.join(OUT, "module_check.json"))[-1]
    bad, ok = [], []
    for i in res["interferences"]:
        why = known(i["a"], i["b"], None)
        (ok if why else bad).append((i["a"], i["b"], round(i["volume_mm3"], 2), why))
    for a, b, v, why in ok: print(f"  đã biết: {a} ~ {b} ({v} mm³): {why}")
    for a, b, v, _ in bad: print(f"  MỚI    : {a} ~ {b} ({v} mm³)")
    print(f"  {res['checked']} cặp đã kiểm, {len(ok)} đã biết, {len(bad)} mới, {len(res['unchecked'])} không kiểm được")
    # ---- 2) tấm cắt laser: dựng từ sketch, xuất DXF, so với bản vẽ cũ ----
    lib.cmds.clear(); plates.OUT = os.path.join(OUT, "dxf"); os.makedirs(plates.OUT, exist_ok=True)
    plates.build(); script = os.path.join(OUT, "plates.json"); lib.save(script); run(script, "--out", os.path.join(OUT, "plates.step"), "--quiet")
    drawings = os.path.abspath(os.path.join(HERE, "..", "..", "drawings"))
    for new, old in (("khay", "tray"), ("tai_batU", "u-ear"), ("lung_batU", "u-back")):
        op = os.path.join(drawings, old + ".dxf")
        if "--update-drawings" in sys.argv:
            shutil.copy(os.path.join(plates.OUT, new + ".dxf"), op); print(f"  đã ghi {op}"); continue
        if not os.path.exists(op): print(f"  DXF {new}: không có bản phát hành để so"); continue
        c = cmp_dxf.compare(op, os.path.join(plates.OUT, new + ".dxf"))
        print(f"  DXF {new}: lỗ {c['holes_new']}/{c['holes_old']} giống hệt={c['holes_identical']}, diện tích viền {c['area_old']} -> {c['area_new']}")
        if not c["holes_identical"]: bad.append((new, old, 0, "lỗ DXF khác bản cũ"))
    # ---- 3) quét va chạm khi lái (tuỳ chọn) ----
    if sweep:
        print("Quét hành trình lái (chậm)…")
        sw = json.load(open(os.path.join(OUT, "module.json")))
        for lo, hi in ((0, 40), (0, -40)):
            sw["commands"].append({"command": "joint.sweep", "params": {"joint": "servo", "from": lo, "to": hi, "step": 4, "budget_s": 450}})
        json.dump(sw, open(os.path.join(OUT, "module_sweep.json"), "w"))
        for r in run(os.path.join(OUT, "module_sweep.json"))[-2:]:
            sb = r.get("stopped_by")
            print("  hết hành trình" if not sb else f"  dừng ở {r.get('stopped_at')}°: {sb['a']} ~ {sb['b']}")
    json.dump({"version": VERSION, "interferences_known": len(ok), "interferences_new": [list(b[:3]) for b in bad]}, open(os.path.join(OUT, "report.json"), "w"), indent=1)
    print("XONG" if not bad else "CÓ VẤN ĐỀ"); sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
