"""Helper: dựng script SolidCraft từ toạ độ khung A của rc-tow-robot.
Khung A: X=trái, Y=lên, Z=phía trước.  SolidCraft: X=A.x, Y=-A.z, Z=A.y (phép quay, không phản chiếu)."""
import json

cmds = []
def add(cmd, **p):
    cmds.append({"command": cmd, "params": p})

def P(x, y, z):            # điểm A -> SC
    return [x, -z, y]
def V(v):                  # vector A -> SC
    return [v[0], -v[2], v[1]]

def box(name, lo, hi, **kw):
    """Hộp theo hai góc trong toạ độ A."""
    lo_sc = [lo[0], -hi[2], lo[1]]
    hi_sc = [hi[0], -lo[2], hi[1]]
    add("solid.box", length=hi_sc[0]-lo_sc[0], width=hi_sc[1]-lo_sc[1], height=hi_sc[2]-lo_sc[2],
        corner=lo_sc, body_name=name, **kw)

def cyl(name, d, h, base, axis, **kw):
    """Trụ: base = tâm đáy, axis = vector đơn vị (A)."""
    add("solid.cylinder", diameter=d, height=h, base=P(*base), axis=V(axis), body_name=name, **kw)

def cut_cyl(targets, d, h, base, axis):
    add("solid.cylinder", diameter=d, height=h, base=P(*base), axis=V(axis), operation="cut", targets=targets)

def move(bodies, matrix, copy=False, name=None):
    p = {"bodies": bodies, "matrix": matrix}
    if copy: p["copy"] = True
    if name: p["body_name"] = name
    add("solid.move", **p)

def M(R, t):
    return [*R[0], t[0], *R[1], t[1], *R[2], t[2]]
I3 = [[1,0,0],[0,1,0],[0,0,1]]
RY = [[0,0,1],[0,1,0],[-1,0,0]]   # trục Z của thanh mẫu -> X
RX = [[1,0,0],[0,0,1],[0,-1,0]]   # trục Z của thanh mẫu -> Y (SC)

def cross(a, b): return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
def addv(*vs): return [sum(c) for c in zip(*vs)]
def mul(v, k): return [x*k for x in v]

# ---- Ke góc 2020: hai tấm 3 mm, mỗi cánh 20 mm, rộng 20 mm ----
def corner_bracket(name, c, a, b):
    """c = đỉnh lồi (toạ độ A), a, b = hai vector đơn vị (A) dọc 2 cánh. Cánh A: a∈[0,20], b∈[0,3]; cánh B: a∈[0,3], b∈[0,20]."""
    w = cross(a, b)
    def ext(la, lb, lw):            # một hộp lệch trục -> (lo, hi) trong A
        pts = []
        for ka in (la[0], la[1]):
            for kb in (lb[0], lb[1]):
                for kw in (lw[0], lw[1]):
                    pts.append(addv(c, mul(a, ka), mul(b, kb), mul(w, kw)))
        return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
    lo1, hi1 = ext((0, 20), (0, 3), (-10, 10))
    lo2, hi2 = ext((0, 3), (0, 20), (-10, 10))
    box(name, lo1, hi1)
    lo, hi = lo2, hi2
    lo_sc = [lo[0], -hi[2], lo[1]]; hi_sc = [hi[0], -lo[2], hi[1]]
    add("solid.box", length=hi_sc[0]-lo_sc[0], width=hi_sc[1]-lo_sc[1], height=hi_sc[2]-lo_sc[2],
        corner=lo_sc, operation="join", targets=[name])

PLATE_T = 3
LIP = 1.8
def tnut(name, seat, h, s, plate=PLATE_T, d=5):
    """T-nut trong rãnh 2020, dạng bậc: phần trên rộng 10 nằm trong khoang rãnh, phần dưới hẹp 6 lọt đáy hình thang.
    s = hướng dọc rãnh (vector đơn vị A)."""
    s0 = plate + LIP
    t1, t2 = 2.2, 1.8                       # dày phần rộng, phần hẹp
    w = [i for i in range(3) if abs(h[i]) < .5 and abs(s[i]) < .5][0]   # trục ngang rãnh
    def part(off0, off1, across, nm, join=False):
        lo = [0, 0, 0]; hi = [0, 0, 0]
        for i in range(3):
            if abs(h[i]) > .5:
                a, b = seat[i] - h[i]*(s0+off0), seat[i] - h[i]*(s0+off1)
                lo[i], hi[i] = min(a, b), max(a, b)
            elif i == w:
                lo[i], hi[i] = seat[i]-across/2, seat[i]+across/2
            else:
                lo[i], hi[i] = seat[i]-5, seat[i]+5
        if join:
            lo_sc = [lo[0], -hi[2], lo[1]]; hi_sc = [hi[0], -lo[2], hi[1]]
            add("solid.box", length=hi_sc[0]-lo_sc[0], width=hi_sc[1]-lo_sc[1], height=hi_sc[2]-lo_sc[2],
                corner=lo_sc, operation="join", targets=[name])
        else:
            box(nm, lo, hi)
    part(0, t1, 10, name)
    part(t1, t1+t2, 6, name, join=True)
    c = addv(seat, mul(h, -(s0 + (t1+t2)/2)))
    cut_cyl([name], d, 6, addv(c, mul(h, -3)), h)

def screw(label, family, size, length, seat, h):
    add("parts.insert", family=family, size=size, length=length, point=P(*seat), direction=V(h), name=label)

def fasten_m5(prefix, plate_body, seat, h, s, length=8, plate=PLATE_T):
    """Vít đầu dù M5 qua tấm xuống T-nut. Khoét lỗ Ø5.5 ở tấm."""
    cut_cyl([plate_body], 5.5, plate + 0.2, addv(seat, mul(h, -plate)), h)
    screw(f"{prefix}_vit", "button_head_cap_screw", "M5", length, seat, h)
    tnut(f"{prefix}_tnut", seat, h, s, plate)

def save(path):
    json.dump({"commands": cmds}, open(path, "w"), indent=1)
