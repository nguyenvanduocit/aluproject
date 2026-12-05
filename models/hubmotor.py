"""Bánh motor hub Ø160 × 54 (6.5", trục một bên) — dựng bằng mặt cong thật để GLB mịn.

Hai body: <tên>_lop (lốp cao su: vai bo R10, 2 rãnh dọc, gai so le) và <tên> (vỏ motor: vành giữ lốp,
nắp ngoài 6 vít, ụ ổ bi phía trục). Số đo lốp/vỏ là giả định theo ảnh hàng bán, chưa có CAD hãng.
Dựng tại gốc với trục = Z của SolidCraft (z > 0 = mặt ngoài), rồi đặt bằng solid.move."""
import math
from lib import add, P

R_OUT, R_BEAD, HALF = 80, 62, 27          # lốp: Ø160, lòng Ø124, rộng 54
HUB_HALF, FL_R, FL_T = 22, 68.5, 3        # vỏ motor rộng 44, vành giữ lốp Ø137 dày 3

def _cyl(name, d, z0, h, op=None, targets=None, center=(0, 0)):
    p = dict(diameter=d, height=h, base=[center[0], center[1], z0], axis=[0, 0, 1])
    if op: p.update(operation=op, targets=targets)
    else: p["body_name"] = name
    add("solid.cylinder", **p)

def _tire(t):
    _cyl(t, 2*R_OUT, -HALF, 2*HALF)
    _cyl(None, 2*R_BEAD, -HALF-1, 2*HALF+2, "cut", [t])
    for z in (HUB_HALF, -HUB_HALF-6):                       # bậc tanh lốp: chừa chỗ cho vành
        _cyl(None, 2*(FL_R+0.5), z, 6, "cut", [t])
    add("solid.fillet", body=t, edges=[[R_OUT, 0, HALF], [R_OUT, 0, -HALF]], radius=10)
    for i, z in enumerate((-7, 7)):                          # rãnh dọc, mặt cắt nửa tròn
        g = f"{t}_g{i}_cut"
        add("solid.torus", major=R_OUT, minor=1.8, center=[0, 0, z], body_name=g)
        add("solid.combine", target=t, tools=[g], operation="cut")
    N = 28; cuts = []                                        # gai ngang so le hai bên vai
    for side in (1, -1):
        for k in range(N):
            a = 2*math.pi*(k + (0.5 if side < 0 else 0))/N
            c, s = math.cos(a), math.sin(a)
            n = f"{t}_s{'p' if side > 0 else 'm'}{k}_cut"
            add("solid.box", length=8, width=3.2, height=22, corner=[R_OUT-3, -1.6, 0 if side > 0 else -22], body_name=n)
            add("solid.move", bodies=[n], matrix=[c, -s, 0, 0,  s, c, 0, 0,  0, 0, 1, side*9.5])
            cuts.append(n)
    add("solid.combine", target=t, tools=cuts, operation="cut")

def _hub(h):
    _cyl(h, 2*R_BEAD, -HUB_HALF, 2*HUB_HALF)
    for z in (HUB_HALF, -HUB_HALF-FL_T):
        _cyl(None, 2*FL_R, z, FL_T, "join", [h])
    add("solid.fillet", body=h, edges=[[FL_R, 0, HUB_HALF+FL_T], [FL_R, 0, -HUB_HALF-FL_T]], radius=1.2)
    top = HUB_HALF + FL_T                                    # nắp ngoài: mặt lõm nông + gờ ổ bi + 6 vít đầu tròn
    _cyl(None, 104, top-1.2, 2, "cut", [h])
    _cyl(None, 34, top-1.2, 1.2, "join", [h])
    for k in range(6):
        a = 2*math.pi*k/6 + math.pi/6
        c = (42*math.cos(a), 42*math.sin(a))
        _cyl(None, 7, top-1.2, 2.4, "join", [h], c)
        _cyl(None, 3, top+0.2, 2, "cut", [h], c)
    # phía trục: mặt lõm (để trục cụt cam lái dừng cách 1 mm) + ụ ổ bi Ø40 + 6 vít, lỗ trục Ø16.5
    bot = -HUB_HALF - FL_T
    _cyl(None, 110, bot-1, FL_T+1, "cut", [h])
    _cyl(None, 40, -HUB_HALF-2, 2, "join", [h])
    for k in range(6):
        a = 2*math.pi*k/6
        c = (42*math.cos(a), 42*math.sin(a))
        _cyl(None, 7, -HUB_HALF-2, 2, "join", [h], c)
        _cyl(None, 3, -HUB_HALF-2.5, 1.5, "cut", [h], c)
    _cyl(None, 16.5, bot-1, 10, "cut", [h])

def hub_wheel(name, center, out):
    """center: tâm bánh (khung A); out: +1 nếu mặt ngoài hướng +X (A), -1 nếu hướng -X."""
    _tire(name + "_lop"); _hub(name)
    R = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]] if out > 0 else [[0, 0, -1], [0, 1, 0], [1, 0, 0]]
    t = P(*center)
    add("solid.move", bodies=[name, name + "_lop"], matrix=[*R[0], t[0], *R[1], t[1], *R[2], t[2]])
    add("appearance.assign", bodies=[name + "_lop"], color="#1b1d20", pbr={"metallic": 0, "roughness": 0.85, "dielectric_ior": 1.5})
    add("appearance.assign", bodies=[name], color="#c9ced4", pbr={"metallic": 0.8, "roughness": 0.35, "dielectric_ior": 1.5})
