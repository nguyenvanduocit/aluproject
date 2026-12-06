#!/usr/bin/env python3
"""Gắn khớp + tạo chuyển động + xuất URDF/MJCF cho cụm lắp bằng BoneDry (https://github.com/wrong-nebula/bonedry).

    python3 tools/rig.py <dự án>           # cần chạy tools/build.py <dự án> trước (đọc out/assembly.json + out/assembly.glb)

Không phải khai báo khớp lần nữa: script đọc thẳng từ lệnh SolidCraft của bản dựng
  - component.create   -> mỗi component là một link (component grounded = gốc, đứng yên)
  - joint.rigid_group  -> chi tiết rời trong nhóm gộp vào component đầu nhóm
  - joint.as_built     -> revolute = hinge, ball = ball; khớp nào khép vòng (cơ cấu 4 khâu)
                          thì thành loop_connect tại đúng điểm đó
Chi tiết rời không thuộc nhóm nào thì gộp vào gốc.

Chuyển động lấy từ MOTIONS trong projects/<tên>/project.py:
    MOTIONS = [{"name": "lai_trai", "duration": 3.0, "actuate": [("servo", 0, 40)], "hold": ["truc_banh_L", "truc_banh_R"]}]
Mỗi clip đi from -> to -> from (cyclic, đặt "cyclic": False để đi một chiều). Nên bắt đầu ở góc dựng (from = 0):
BoneDry chỉ có 4 bước để kéo cơ cấu tới góc from, xa quá thì vòng chưa kịp khép.
"hold" = khớp giữ yên ở góc dựng (vd. trục bánh khi chỉ xem lái). "collision": True bật lint va chạm khi quét (chậm, ~5 phút).
"fps" mặc định 480 (xem FPS).
Đầu ra: projects/<tên>/out/rig/  links.glb (mỗi link một mesh), rig.bd (script BoneDry, đọc được),
<motion>.bd, <motion>_8f.png (8 khung hình), <motion>.glb (GLB có animation), rig.urdf (+ báo cáo phần mất khi đổi sang URDF),
rig.mjcf, report.json (khối lượng, sai số khép vòng, lint, góc nhỏ nhất/lớn nhất của từng bản lề). Thoát mã 1 nếu lint --strict báo lỗi.

Đơn vị trong rig.bd là mm (units("mm")), trục giống SolidCraft (Z lên). BoneDry build từ commit ghim bên dưới
vào tools/.tools/ bằng cargo; đặt BONEDRY_BIN để dùng bản có sẵn."""
import array, json, math, os, re, shutil, struct, subprocess, sys
from collections import deque

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOOLS = os.path.join(HERE, ".tools")
COMMIT = "95935eace1483af47258e3a69345a030d7e119c9"   # ghim: repo chưa có bản phát hành
# 1 bước XPBD mỗi khung hình: 30 fps thì servo trễ ~5° và vòng lái hở ~0,5 mm; 480 fps bám lệnh tới 0,01°
FPS = 480
BIN = os.environ.get("BONEDRY_BIN") or os.path.join(TOOLS, f"bonedry-{COMMIT[:7]}")

def ensure_bonedry():
    if os.path.exists(BIN): return
    if not shutil.which("cargo"): sys.exit("Cần cargo (Rust) để build BoneDry, hoặc đặt BONEDRY_BIN.")
    src = os.path.join(TOOLS, "bonedry-src")
    os.makedirs(TOOLS, exist_ok=True)
    if not os.path.exists(src):
        subprocess.run(["git", "clone", "-q", "https://github.com/wrong-nebula/bonedry.git", src], check=True)
    subprocess.run(["git", "-C", src, "fetch", "-q", "origin"], check=True)
    subprocess.run(["git", "-C", src, "checkout", "-q", COMMIT], check=True)
    print("Build BoneDry (~2 phút lần đầu)…")
    subprocess.run(["cargo", "build", "--release", "-q", "-p", "bonedry-cli"], cwd=src, check=True)
    shutil.copy(os.path.join(src, "target", "release", "bonedry"), BIN)

# ---------------- GLB: đọc, gộp mesh theo link, ghi ----------------
def read_glb(path):
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl])
    bl = struct.unpack_from("<I", b, 20 + jl)[0]
    return g, b[28 + jl:28 + jl + bl]

def mat_mul(a, b):      # 4x4 hàng-chính
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

def node_matrix(n):
    if "matrix" in n:
        m = n["matrix"]                                  # glTF: cột-chính
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    x, y, z, w = n.get("rotation", [0, 0, 0, 1]); t = n.get("translation", [0, 0, 0]); s = n.get("scale", [1, 1, 1])
    R = [[1 - 2*(y*y + z*z), 2*(x*y - z*w), 2*(x*z + y*w)],
         [2*(x*y + z*w), 1 - 2*(x*x + z*z), 2*(y*z - x*w)],
         [2*(x*z - y*w), 2*(y*z + x*w), 1 - 2*(x*x + y*y)]]
    return [[R[r][0]*s[0], R[r][1]*s[1], R[r][2]*s[2], t[r]] for r in range(3)] + [[0, 0, 0, 1]]

def accessor(g, binb, i):
    a = g["accessors"][i]; bv = g["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    n = {"SCALAR": 1, "VEC3": 3}[a["type"]] * a["count"]
    code = {5126: "f", 5125: "I", 5123: "H", 5121: "B"}[a["componentType"]]
    assert bv.get("byteStride", 0) in (0, array.array(code).itemsize * (n // a["count"])), "byteStride không hỗ trợ"
    arr = array.array(code); arr.frombytes(binb[off:off + n * arr.itemsize])
    return arr

def merge_links(g, binb, owner_of):
    """owner_of(top_level_node_name) -> tên link. Trả về {link: [(mat, pos, nor, idx)]} trong toạ độ glTF (Y lên, mét)."""
    nodes = g["nodes"]; out = {}
    def walk(i, M, link):
        n = nodes[i]; M = mat_mul(M, node_matrix(n))
        if "mesh" in n:
            R = [row[:3] for row in M[:3]]; sc = math.sqrt(sum(R[r][0] ** 2 for r in range(3)))
            for p in g["meshes"][n["mesh"]]["primitives"]:
                P = accessor(g, binb, p["attributes"]["POSITION"]); N = accessor(g, binb, p["attributes"]["NORMAL"])
                pos = array.array("f"); nor = array.array("f")
                for k in range(0, len(P), 3):
                    x, y, z = P[k], P[k+1], P[k+2]
                    pos.extend(M[r][0]*x + M[r][1]*y + M[r][2]*z + M[r][3] for r in range(3))
                    a, b_, c = N[k], N[k+1], N[k+2]
                    nor.extend((R[r][0]*a + R[r][1]*b_ + R[r][2]*c) / sc for r in range(3))
                idx = array.array("I", accessor(g, binb, p["indices"]))
                out.setdefault(link, []).append((p.get("material"), pos, nor, idx))
        for c in n.get("children", []): walk(c, M, link)
    I4 = [[1 if r == c else 0 for c in range(4)] for r in range(4)]
    for r in g["scenes"][g.get("scene", 0)]["nodes"]:
        rn = nodes[r]; M = mat_mul(I4, node_matrix(rn))
        for c in rn.get("children", []):
            walk(c, M, owner_of(nodes[c].get("name", "")))
        if "mesh" in rn: walk(r, I4, owner_of(rn.get("name", "")))
    return out

def write_glb(path, links, materials, origins):
    """origins: {link: điểm gốc trong toạ độ SolidCraft (mm)}; link nhận gốc toạ độ tại khớp nối với link cha."""
    g = {"asset": {"version": "2.0", "generator": "aluproject tools/rig.py"}, "scene": 0, "scenes": [{"nodes": []}],
         "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "buffers": [], "materials": materials}
    blob = bytearray()
    def put(arr, target, typ, ctype, mm=False):
        while len(blob) % 4: blob.append(0)
        g["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(arr) * arr.itemsize, "target": target})
        blob.extend(arr.tobytes())
        a = {"bufferView": len(g["bufferViews"]) - 1, "componentType": ctype, "type": typ,
             "count": len(arr) // (3 if typ == "VEC3" else 1)}
        if mm: a["min"] = [min(arr[i::3]) for i in range(3)]; a["max"] = [max(arr[i::3]) for i in range(3)]
        g["accessors"].append(a); return len(g["accessors"]) - 1
    for name, prims in links.items():
        # BoneDry lấy vật liệu của primitive cuối làm màu cả link: để primitive lớn nhất cuối cùng
        prims = sorted(prims, key=lambda p: len(p[1]))
        o = origins.get(name, [0, 0, 0]); og = [o[0] / 1000, o[2] / 1000, -o[1] / 1000]   # SC (Z lên, mm) -> glTF (Y lên, m)
        mesh = {"name": name, "primitives": []}
        for mat, pos, nor, idx in prims:
            pos = array.array("f", (v - og[i % 3] for i, v in enumerate(pos)))
            pr = {"attributes": {"POSITION": put(pos, 34962, "VEC3", 5126, True), "NORMAL": put(nor, 34962, "VEC3", 5126)},
                  "indices": put(idx, 34963, "SCALAR", 5125)}
            if mat is not None: pr["material"] = mat
            mesh["primitives"].append(pr)
        g["meshes"].append(mesh)
        g["nodes"].append({"name": name, "mesh": len(g["meshes"]) - 1, "translation": og})
        g["scenes"][0]["nodes"].append(len(g["nodes"]) - 1)
    g["buffers"].append({"byteLength": len(blob)})
    js = json.dumps(g, ensure_ascii=False).encode(); js += b" " * (-len(js) % 4)
    while len(blob) % 4: blob.append(0)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(blob), 0x004E4942)); f.write(blob)

# ---------------- khớp SolidCraft -> BoneDry ----------------
def occ_name(o): return o.rsplit(":", 1)[0]
def fmt(v): return "(" + ", ".join(f"{x:g}" for x in v) + ")"

def plan(commands):
    comps, ground, owner, joints = [], None, {}, []
    for c in commands:
        p = c["params"]
        if c["command"] == "component.create":
            comps.append(p["name"])
            if p.get("grounded"): ground = p["name"]
        elif c["command"] == "joint.rigid_group":
            head = occ_name(p["occurrences"][0])
            for o in p["occurrences"][1:]: owner[occ_name(o)] = head
        elif c["command"] == "joint.as_built":
            joints.append(p)
    if not ground: sys.exit("Bản dựng không có component grounded (gốc).")
    linked = {ground} | {occ_name(j[k]) for j in joints for k in ("a", "b")}
    def owner_of(n):
        n = occ_name(n)
        if n in linked: return n
        return owner[n] if owner.get(n) in linked else ground
    # cây khung từ gốc (BFS theo thứ tự khớp); khớp nối hai link đã có trong cây = khép vòng
    tree, loops, seen, q = [], [], {ground}, deque([ground])
    used = set()
    while q:
        cur = q.popleft()
        for j in joints:
            a, b = occ_name(j["a"]), occ_name(j["b"])
            if j["name"] in used or cur not in (a, b): continue
            other = b if cur == a else a
            used.add(j["name"])
            if other in seen: loops.append(j)
            else: seen.add(other); q.append(other); tree.append((j, cur, other))
    for j in joints:
        if j["name"] not in used: loops.append(j)      # khớp không nối tới gốc
    lines = []
    for j, parent, child in tree:
        pt, ax = j["at"]["point"], j["at"].get("z", [0, 0, 1])
        if j["type"] == "revolute":
            rng = f", range={fmt(j['limits'][0])}" if j.get("limits") else ""
            lines.append(f'  | joint("{j["name"]}", parent="{parent}", child="{child}", type="hinge", anchor={fmt(pt)}, axis={fmt(ax)}{rng})')
        elif j["type"] == "ball":
            lines.append(f'  | joint("{j["name"]}", parent="{parent}", child="{child}", type="ball", anchor={fmt(pt)})')
        elif j["type"] in ("rigid", "fixed"):
            lines.append(f'  | joint("{j["name"]}", parent="{parent}", child="{child}", type="fixed", anchor={fmt(pt)})')
        else: sys.exit(f"Khớp {j['name']}: loại {j['type']} chưa đổi được sang BoneDry")
    for j in loops:
        a, b = occ_name(j["a"]), occ_name(j["b"]); pt = j["at"]["point"]
        lines.append(f'  | loop_connect("{j["name"]}", a="{a}", b="{b}", at={fmt(pt)})')
        if j["type"] == "revolute":            # bản lề khép vòng = 2 chốt trên trục
            ax = j["at"].get("z", [0, 0, 1]); pt2 = [pt[i] + 20 * ax[i] for i in range(3)]
            lines.append(f'  | loop_connect("{j["name"]}_2", a="{a}", b="{b}", at={fmt(pt2)})')
    origins = {child: j["at"]["point"] for j, _, child in tree}
    hinges = [(j["name"], parent, child, j["at"].get("z", [0, 0, 1])) for j, parent, child in tree if j["type"] == "revolute"]
    return ground, owner_of, lines, origins, hinges

# ---------------- đọc lại góc khớp từ GLB animation BoneDry xuất ----------------
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return (aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx, aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz)

def hinge_ranges(glb, hinges):
    """{khớp: (góc nhỏ nhất, góc lớn nhất)} theo độ, góc của link con so với link cha quanh trục khớp."""
    g, binb = read_glb(glb)
    an = g["animations"][0]; rot = {}
    for ch in an["channels"]:
        if ch["target"]["path"] == "rotation":
            s_ = an["samplers"][ch["sampler"]]
            rot[g["nodes"][ch["target"]["node"]]["name"]] = accessor4(g, binb, s_["output"])
    n = len(next(iter(rot.values()))) // 4
    out = {}
    for jn, parent, child, ax in hinges:
        axg = (ax[0], ax[2], -ax[1])                                  # SC -> glTF
        ang = []
        for i in range(n):
            qp = rot[parent][4*i:4*i+4] if parent in rot else (0, 0, 0, 1)
            qc = rot[child][4*i:4*i+4] if child in rot else (0, 0, 0, 1)
            x, y, z, w = qmul((-qp[0], -qp[1], -qp[2], qp[3]), qc)
            ang.append(math.degrees(2 * math.atan2(x*axg[0] + y*axg[1] + z*axg[2], w)))
        ang = [a - 360 if a > 180 else a + 360 if a < -180 else a for a in ang]
        out[jn] = (round(min(ang), 2), round(max(ang), 2))
    return out

def accessor4(g, binb, i):
    a = g["accessors"][i]; bv = g["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    arr = array.array("f"); arr.frombytes(binb[off:off + 16 * a["count"]]); return arr

def main():
    if len(sys.argv) != 2: sys.exit(__doc__.split("\n\n")[0])
    name = sys.argv[1]; pdir = os.path.join(ROOT, "projects", name); out = os.path.join(pdir, "out")
    asm_json, asm_glb = os.path.join(out, "assembly.json"), os.path.join(out, "assembly.glb")
    if not (os.path.exists(asm_json) and os.path.exists(asm_glb)): sys.exit(f"Chạy trước: python3 tools/build.py {name}")
    sys.path[:0] = [pdir, os.path.join(ROOT, "models"), HERE]
    import project
    motions = getattr(project, "MOTIONS", None)
    if not motions: sys.exit(f"projects/{name}/project.py chưa có MOTIONS")
    ensure_bonedry()
    rdir = os.path.join(out, "rig"); os.makedirs(rdir, exist_ok=True)

    ground, owner_of, joint_lines, origins, hinges = plan(json.load(open(asm_json))["commands"])
    g, binb = read_glb(asm_glb)
    links = merge_links(g, binb, owner_of)
    write_glb(os.path.join(rdir, "links.glb"), links, g.get("materials", []), origins)
    print(f"{len(links)} link: " + ", ".join(f"{k} ({len(v)} mảnh)" for k, v in links.items()))

    report = {"bonedry": COMMIT, "links": list(links), "motions": {}}; failed = False
    for k, m in enumerate(motions):
        act = "\n".join(f'  | actuate("{a[0]}", from={a[1]:g}, to={a[2]:g}, ease="smoothstep", cyclic={"true" if m.get("cyclic", True) else "false"})'
                        for a in m["actuate"])
        act += "".join(f'\n  | actuate("{h}", from=0, to=0, cyclic=false)' for h in m.get("hold", []))
        bd = (f'// Sinh bởi tools/rig.py từ out/assembly.json — đừng sửa tay\nunits("mm")\n'
              f'asm = load("links.glb")\nrig = asm\n  | rig_from_parts(root="{ground}", name="{name}", density={getattr(project, "DENSITY", 2700)})\n'
              + "\n".join(joint_lines) +
              f'\nclip = rig\n  | animate(name="{m["name"]}", duration={m.get("duration", 3.0)}, fps={m.get("fps", FPS)}, loop=true)\n{act}\n'
              f'  | lint(swept_collision={"true" if m.get("collision") else "false"})\n')
        bd_path = os.path.join(rdir, f"{m['name']}.bd"); open(bd_path, "w").write(bd)
        outs = [f"{m['name']}_8f.png", f"{m['name']}.glb"] + (["rig.urdf", "rig.mjcf"] if k == 0 else [])
        cmd = [BIN, "eval", "--json", "--strict"] + [x for o in outs for x in ("--out", o)] + [os.path.basename(bd_path)]
        print(f"BoneDry: {m['name']} → " + ", ".join(outs))
        r = subprocess.run(cmd, cwd=rdir, capture_output=True, text=True)
        if r.returncode not in (0, 2):
            sys.exit(f"BoneDry lỗi ({r.returncode}): {(r.stderr or r.stdout)[-1500:]}")
        try: res = json.loads(r.stdout)
        except ValueError: res = {"stdout": r.stdout[-2000:]}
        res["hinge_deg"] = hinge_ranges(os.path.join(rdir, f"{m['name']}.glb"), hinges)
        report["motions"][m["name"]] = res
        for jn, (lo, hi) in res["hinge_deg"].items():
            if abs(hi - lo) > 0.01: print(f"  {jn:<14} {lo:8.2f}° … {hi:7.2f}°")
        print(f"  sai số khép vòng lớn nhất {res.get('max_loop_residual_m', 0) * 1000:.3f} mm")
        for i in res.get("lint", {}).get("issues", []): print(f"  lint {i['severity']}: {i['message']}")
        if r.returncode == 2: failed = True
    json.dump(report, open(os.path.join(rdir, "report.json"), "w"), indent=1, ensure_ascii=False)
    print(("CÓ VẤN ĐỀ" if failed else "XONG") + f" → {os.path.relpath(rdir, ROOT)}/"); sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
