#!/usr/bin/env python3
"""Dựng một dự án trong aluproject bằng SolidCraft và kiểm tra.

    python3 tools/build.py <dự án>                    # dựng + va chạm + STEP/GLB/DXF + so DXF phát hành
    python3 tools/build.py <dự án> --sweep            # thêm quét va chạm cả hành trình (chậm, ~8 phút)
    python3 tools/build.py <dự án> --update-drawings  # ghi DXF mới vào projects/<dự án>/drawings/

Dự án là thư mục projects/<tên>/ có project.py (assembly(), known(), tuỳ chọn PLATES/plates()/SWEEP).
Đầu ra: projects/<tên>/out/. Thoát mã 1 nếu có va chạm ngoài danh sách đã biết.
Xem mô hình: python3 tools/serve.py"""
import importlib, json, os, platform, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOOLS = os.path.join(HERE, ".tools")
GLB_CHORD = "0.02"                                 # mm, xem chỗ xuất GLB
VERSION = "0.54.1"                                  # ghim bản: SolidCraft ra bản mới gần như mỗi ngày
CLI_DIR = os.path.join(TOOLS, f"solidcraft-cli-{VERSION}-macos-universal")
CLI = os.environ.get("SOLIDCRAFT_CLI") or os.path.join(CLI_DIR, "solidcraft-cli")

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

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        names = sorted(d for d in os.listdir(os.path.join(ROOT, "projects")) if os.path.exists(os.path.join(ROOT, "projects", d, "project.py")))
        sys.exit(__doc__.split("\n\n")[0] + "\n\nDự án có sẵn: " + ", ".join(names))
    name = args[0]; pdir = os.path.join(ROOT, "projects", name)
    if not os.path.exists(os.path.join(pdir, "project.py")): sys.exit(f"Không có projects/{name}/project.py")
    sweep = "--sweep" in sys.argv
    OUT = os.path.join(pdir, "out")
    ensure_cli(); os.makedirs(OUT, exist_ok=True)
    sys.path[:0] = [pdir, os.path.join(ROOT, "models"), HERE]       # project > models > tools
    import lib, dxfcmp
    proj = importlib.import_module("project")

    # ---- 1) cụm lắp ----
    lib.cmds.clear(); proj.assembly()
    script = os.path.join(OUT, "assembly.json"); lib.save(script)
    chk = json.load(open(script)); chk["commands"].append({"command": "inspect.interference", "params": {"budget_s": 500}})
    json.dump(chk, open(os.path.join(OUT, "assembly_check.json"), "w"))
    print("Dựng cụm lắp + STEP + GLB…")
    # GLB: sai số dây cung cố định 0.02 mm, mịn hơn mức mặc định (2e-4 kích thước mỗi body) trên mặt cong lớn
    # mà nhẹ hơn (~10 MB thay vì ~16 MB) vì vít, đai ốc nhỏ không bị chia lưới quá dày
    run(script, "--out", os.path.join(OUT, "assembly.step"), "--out", os.path.join(OUT, "assembly.glb"), "--quiet", "--chord", GLB_CHORD)
    print("Kiểm tra va chạm…")
    res = run(os.path.join(OUT, "assembly_check.json"))[-1]
    bad, ok = [], []
    for i in res["interferences"]:
        why = proj.known(i["a"], i["b"])
        (ok if why else bad).append((i["a"], i["b"], round(i["volume_mm3"], 2), why))
    for a, b, v, why in ok: print(f"  đã biết: {a} ~ {b} ({v} mm³): {why}")
    for a, b, v, _ in bad: print(f"  MỚI    : {a} ~ {b} ({v} mm³)")
    print(f"  {res['checked']} cặp đã kiểm, {len(ok)} đã biết, {len(bad)} mới, {len(res['unchecked'])} không kiểm được")

    # ---- 2) tấm cắt laser: dựng từ sketch, xuất DXF, so với bản phát hành ----
    plate_list = getattr(proj, "PLATES", [])
    if plate_list:
        lib.cmds.clear(); dxf_out = os.path.join(OUT, "dxf"); os.makedirs(dxf_out, exist_ok=True)
        proj.plates(dxf_out); script = os.path.join(OUT, "plates.json"); lib.save(script)
        run(script, "--out", os.path.join(OUT, "plates.step"), "--quiet")
        drawings = os.path.join(pdir, "drawings")
        for new, old in plate_list:
            op = os.path.join(drawings, old + ".dxf")
            if "--update-drawings" in sys.argv:
                os.makedirs(drawings, exist_ok=True); shutil.copy(os.path.join(dxf_out, new + ".dxf"), op); print(f"  đã ghi {op}"); continue
            if not os.path.exists(op): print(f"  DXF {new}: không có bản phát hành để so"); continue
            c = dxfcmp.compare(op, os.path.join(dxf_out, new + ".dxf"))
            print(f"  DXF {new}: lỗ {c['holes_new']}/{c['holes_old']} giống hệt={c['holes_identical']}, diện tích viền {c['area_old']} -> {c['area_new']}")
            if not c["holes_identical"]: bad.append((new, old, 0, "lỗ DXF khác bản phát hành"))

    # ---- 3) quét va chạm khi lái (tuỳ chọn) ----
    sw_cfg = getattr(proj, "SWEEP", None)
    if sweep and sw_cfg:
        print("Quét hành trình (chậm)…")
        sw = json.load(open(os.path.join(OUT, "assembly.json")))
        for lo, hi in sw_cfg["ranges"]:
            sw["commands"].append({"command": "joint.sweep", "params": {"joint": sw_cfg["joint"], "from": lo, "to": hi, "step": sw_cfg.get("step", 4), "budget_s": 450}})
        json.dump(sw, open(os.path.join(OUT, "assembly_sweep.json"), "w"))
        for r in run(os.path.join(OUT, "assembly_sweep.json"))[-len(sw_cfg["ranges"]):]:
            sb = r.get("stopped_by")
            print("  hết hành trình" if not sb else f"  dừng ở {r.get('stopped_at')}°: {sb['a']} ~ {sb['b']}")
    json.dump({"version": VERSION, "interferences_known": len(ok), "interferences_new": [list(b[:3]) for b in bad]}, open(os.path.join(OUT, "report.json"), "w"), indent=1)
    print("XONG" if not bad else "CÓ VẤN ĐỀ"); sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
