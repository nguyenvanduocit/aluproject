from lib import *

# ---------- thông số từ spec.js (mm, khung A) ----------
SIDEX, P20 = 195, 20
BAR_LEN = 600
RAIL_TOP, RAIL_BOT, RAIL_Y = 170, 150, 160
FRONT_Z, REAR_Z = 190, -50
CROSS_LEN = 2*(SIDEX + P20/2)        # 410
SIDE_LEN = FRONT_Z - REAR_Z - P20    # 220
POST_BOT = 69
POST_LEN = RAIL_BOT - POST_BOT       # 81
SIDE_MID_Z = (FRONT_Z + REAR_Z)/2    # 70

def build_frame():
    # --- thanh mẫu 2020 (dọc theo SC Z), cắt rãnh chữ T một lần ---
    for n, L in [("P600", BAR_LEN), ("P410", CROSS_LEN), ("P220", SIDE_LEN), ("P081", POST_LEN)]:
        add("solid.box", length=20, width=20, height=L, corner=[-10, -10, 0], body_name=n)
    slot = [(-3.1, 10.5), (3.1, 10.5), (3.1, 8.2), (5.4, 8.2), (5.4, 6.0),
            (2.6, 3.4), (-2.6, 3.4), (-5.4, 6.0), (-5.4, 8.2), (-3.1, 8.2)]
    def rot(p, k):
        x, y = p
        for _ in range(k): x, y = -y, x
        return [round(x, 3), round(y, 3)]
    add("sketch.create", plane="XY", name="Profile2020")
    for k in range(4):
        add("sketch.line", points=[rot(p, k) for p in slot], closed=True)
    add("sketch.circle.center", center=[0, 0], diameter=4.2)
    add("sketch.finish")
    add("solid.extrude", distance=BAR_LEN, operation="cut", targets=["P600", "P410", "P220", "P081"])

    # --- đặt thanh (SC: X=A.x, Y=-A.z, Z=A.y) ---
    move(["P600"], M(RY, (-300, 0, 180)), copy=True, name="bar")
    for nm, az in [("cross_front", FRONT_Z), ("cross_rear", REAR_Z)]:
        move(["P410"], M(RY, (-CROSS_LEN/2, -az, RAIL_Y)), copy=True, name=nm)
    for nm, sx in [("side_L", 1), ("side_R", -1)]:
        move(["P220"], M(RX, (sx*SIDEX, -(SIDE_MID_Z + SIDE_LEN/2), RAIL_Y)), copy=True, name=nm)
    for nm, sx in [("post_L", 1), ("post_R", -1)]:
        move(["P081"], M(I3, (sx*SIDEX, 0, POST_BOT)), copy=True, name=nm)
    for n in ["P600", "P410", "P220", "P081"]:
        add("solid.remove", bodies=[n])

def build_brackets():
    n = 0
    def bracket(tag, c, a, b, first, second, sB=None):
        """Ke góc + 2 vít M5/T-nut. first nằm phía b<0 (vít cánh A), second phía a<0 (vít cánh B)."""
        nm = f"keGoc_{tag}"
        corner_bracket(nm, c, a, b)
        # cánh A (dọc a): vít tại a=10, đầu ở b=3, hướng đầu = +b, bắt vào `first`
        fasten_m5(f"{nm}_A", nm, addv(c, mul(a, 10), mul(b, 3)), b, a)
        # cánh B (dọc b): vít tại b=10, đầu ở a=3, hướng đầu = +a, bắt vào `second`
        fasten_m5(f"{nm}_B", nm, addv(c, mul(b, 10), mul(a, 3)), a, sB or b)
    # (1) bốn góc khung module
    for sx in (1, -1):
        for sz in (1, -1):
            cz = FRONT_Z if sz > 0 else REAR_Z
            c = [sx*(SIDEX-10), RAIL_Y, cz - sz*10]
            bracket(f"khung_{'T' if sx>0 else 'P'}{'tr' if sz>0 else 'sa'}", c, [-sx,0,0], [0,0,-sz], "cross", "side")
    # (2) khung dưới thanh kẹp 2020: ke giữa thanh kẹp và thanh dọc
    for sx in (1, -1):
        for sz in (1, -1):
            c = [sx*SIDEX, RAIL_TOP, sz*10]
            bracket(f"kep_{'T' if sx>0 else 'P'}{'tr' if sz>0 else 'sa'}", c, [0,0,sz], [0,1,0], "side", "bar", sB=[1,0,0])
    # (3) trụ bát lái dưới thanh dọc
    for sx in (1, -1):
        for sz in (1, -1):
            c = [sx*SIDEX, RAIL_BOT, sz*10]
            bracket(f"tru_{'T' if sx>0 else 'P'}{'tr' if sz>0 else 'sa'}", c, [0,0,sz], [0,-1,0], "side", "post")

def build_tray_and_loads():
    T = dict(w=360, d=265, t=3, z=67.5)
    TRAY_BOT = RAIL_BOT - T['t']
    box("tray", [-T['w']/2, TRAY_BOT, T['z']-T['d']/2], [T['w']/2, RAIL_BOT, T['z']+T['d']/2])
    # bo tròn R15 bốn góc đứng
    add("solid.fillet", edges=[P(sx*T['w']/2, TRAY_BOT+1.5, T['z']+sz*T['d']/2) for sx in (1,-1) for sz in (1,-1)], radius=15)
    # lỗ: M5 xuống thanh ngang, dây rút pin, dây rút mạch, vít servo, khe servo
    holes = [(5.5, x, z) for x in (150,-150) for z in (FRONT_Z, REAR_Z)]
    holes += [(6, x, z) for x in (-110,110) for z in (138-20, 138+20)]
    holes += [(4, 110+dx, 40+dz) for dx in (-50,50) for dz in (-12,12)]
    SV_Z = 80 - 19.5                      # tâm thân servo
    holes += [(4.5, ex*8.5, SV_Z+ez*37.5) for ex in (1,-1) for ez in (1,-1)]
    for d, x, z in holes:
        cut_cyl(["tray"], d, 5, [x, TRAY_BOT-1, z], [0,1,0])
    cb = [-15.5, TRAY_BOT-1, SV_Z-33.5], [15.5, RAIL_BOT+1, SV_Z+33.5]
    box("tray_cut", *cb)
    add("solid.combine", operation="cut", target="tray", tools=["tray_cut"])
    # tải: pin, mạch
    box("pin_36V", [-100, RAIL_BOT, 138-40], [100, RAIL_BOT+60, 138+40])
    box("mach_dk", [110-60, RAIL_BOT, 40-20], [110+60, RAIL_BOT+30, 40+20])
    # vít M5 khay -> T-nut dưới thanh ngang
    for x in (150, -150):
        for z in (FRONT_Z, REAR_Z):
            seat = [x, TRAY_BOT, z]; h = [0,-1,0]
            screw(f"khay_vit_{x}_{z}", "button_head_cap_screw", "M5", 8, seat, h)
            tnut(f"khay_tnut_{x}_{z}", seat, h, [1,0,0], plate=T['t'])

if __name__ == "__main__":
    build_frame(); build_brackets(); build_tray_and_loads()
    save("stage1.json")
