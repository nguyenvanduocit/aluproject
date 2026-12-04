"""Helper: dựng script SolidCraft từ toạ độ khung A của rc-tow-robot.
Khung A: X=trái, Y=lên, Z=phía trước.  SolidCraft: X=A.x, Y=-A.z, Z=A.y (phép quay, không phản chiếu)."""
import json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS = os.path.join(ROOT, "models")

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

def save(path):
    json.dump({"commands": cmds}, open(path, "w"), indent=1)
