"""3 tấm cắt laser: dựng từ sketch (một nguồn) -> khối 3D + DXF. Toạ độ khớp bản vẽ cũ (u = x, v = z - tray.z)."""
import json, sys, os
import lib
from lib import add, save

OUT = os.path.abspath("plates_out")

def plate(name, t, loops, holes, extras=None):
    """loops: danh sách lệnh vẽ đường viền; holes: [(x,y,d)]."""
    add("sketch.create", plane="XY", name=name)
    for c, p in loops:
        add(c, **p)
    for x, y, d in holes:
        add("sketch.circle.center", center=[x, y], diameter=d)
    for c, p in (extras or []):
        add(c, **p)
    add("sketch.finish")
    add("sketch.export_dxf", sketch=name, path=f"{OUT}/{name}.dxf", layers="roles", join=True)
    add("solid.extrude", distance=t, body_name=name)

def build():
    # --- khay nhôm 3 mm: 360×265, R15; khe servo 31×66 tâm v=-7; 16 lỗ
    T_Z = 67.5; SV_Z = 80 - 19.5
    holes = [(x, z - T_Z, 5.5) for x in (150, -150) for z in (190, -50)]
    holes += [(x, z - T_Z, 6) for x in (-110, 110) for z in (138-20, 138+20)]
    holes += [(110+dx, 40+dz-T_Z, 4) for dx in (-50, 50) for dz in (-12, 12)]
    holes += [(ex*8.5, SV_Z+ez*37.5-T_Z, 4.5) for ex in (1, -1) for ez in (1, -1)]
    plate("khay", 3,
          [("sketch.rectangle.rounded", dict(p0=[-180, -132.5], p1=[180, 132.5], radius=15))],
          holes,
          extras=[("sketch.rectangle.two_point", dict(p0=[-15.5, SV_Z-T_Z-33], p1=[15.5, SV_Z-T_Z+33]))])
    # --- tai bát U: dài 25 + đầu tròn R22, lỗ M10 Ø10.5
    plate("tai_batU", 3,
          [("sketch.line", dict(points=[[0, -22], [25, -22]])),
           ("sketch.arc.three_point", dict(start=[25, -22], end=[25, 22], through=[47, 0])),
           ("sketch.line", dict(points=[[25, 22], [0, 22], [0, -22]]))],
          [(25, 0, 10.5)])
    # --- lưng bát U 50×50, R3, 2 lỗ M5 cách ±12
    plate("lung_batU", 3,
          [("sketch.rectangle.rounded", dict(p0=[-25, -25], p1=[25, 25], radius=3))],
          [(0, -12, 5.5), (0, 12, 5.5)])

if __name__ == "__main__":
    lib.cmds.clear(); build(); save("plates.json")
