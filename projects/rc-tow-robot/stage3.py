import json
import lib
from lib import *
from hardware import *
import stage1, stage2
from stage2 import sfx, KX, PIN_Y, ARM_LEN, HUB_X, AXLE_Y

def all_bodies_static():
    """Tên các body gốc (không phải component từ parts.insert) thuộc phần đứng yên."""
    names = ["bar", "cross_front", "cross_rear", "side_L", "side_R", "post_L", "post_R", "tray", "pin_36V", "mach_dk"]
    for c in lib.cmds:
        p = c["params"]
        if c["command"] == "solid.box" and p.get("body_name") and "operation" not in p:
            n = p["body_name"]
            if n.startswith(("keGoc", "khay_tnut", "keL_", "batU", "chan_", "cum_")) or n.endswith("_tnut"):
                names.append(n)
        if c["command"] == "solid.cylinder" and p.get("body_name") and "operation" not in p:
            n = p["body_name"]
            if n.startswith(("chan_", "cum_")): names.append(n)
        if c["command"] == "solid.move" and p.get("copy") and p.get("body_name"):
            names.append(p["body_name"])
    return sorted(set(names))

def build():
    lib.cmds.clear()
    stage1.build_frame(); stage1.build_brackets(); stage1.build_tray_and_loads()
    stage2.stroller_side(); stage2.steering_and_wheels(); stage2.servo_linkage()
    root_bodies = {c["params"]["body_name"] for c in lib.cmds if c["command"] in ("solid.box","solid.cylinder","solid.torus") and c["params"].get("body_name")}
    root_bodies |= {c["params"]["body_name"] for c in lib.cmds if c["command"]=="solid.move" and c["params"].get("copy") and c["params"].get("body_name")}
    root_bodies -= {"P600","P410","P220","P081"}
    root_bodies = {b for b in root_bodies if not b.endswith("_cut")}
    for c in lib.cmds:                      # body gộp vào body khác (join) thì không còn; body.rename đổi tên
        q = c["params"]
        if c["command"] == "solid.combine" and q.get("operation") == "join": root_bodies -= set(q["tools"])
        elif c["command"] == "body.rename" and q["body"] in root_bodies: root_bodies.remove(q["body"]); root_bodies.add(q["name"])
    # --- nhóm chuyển động
    moving = {}
    for sx in (1, -1):
        s = sfx(sx)
        moving[f"cam_{s}"] = [f"camlai_{s}", f"camlai_{s}_dem_tren", f"camlai_{s}_dem_duoi", f"trucmotor_{s}",
                              f"ubolt_{s}1", f"ubolt_{s}1_banma", f"ubolt_{s}2", f"ubolt_{s}2_banma"]
        moving[f"banhxe_{s}"] = [f"banh_{s}", f"banh_{s}_lop"]
        moving[f"giang_{s}"] = [f"thanggiang_{s}", f"thanggiang_{s}_daioc1", f"thanggiang_{s}_daioc2"]
    moving["tayservo_g"] = ["tayservo"]
    mv_all = {b for v in moving.values() for b in v}
    static = sorted(root_bodies - mv_all)
    add("component.create", name="Ground", grounded=True, activate=False)
    add("component.move_bodies", bodies=static, component="Ground")
    for g, bodies in moving.items():
        add("component.create", name=g, grounded=False, activate=False)
        add("component.move_bodies", bodies=bodies, component=g)
    return moving

def joints():
    SPLINE_Y = 146.3 - 23.7                    # đầu trục servo (A.y)
    TIP_Y = {1: SPLINE_Y - 1 - 6, -1: SPLINE_Y - 1 - 12 - 1 - 6}
    EYE_Y = stage2.ARM_Y0 - 1 - 6
    TIP_Z = 80 - 65
    occ = lambda n: f"{n}:1"
    # nhóm cứng: cam lái + trục + bulong chữ U + ê-cu; tay servo + bulong
    for sx in (1, -1):
        s = sfx(sx)
        members = [occ(f"cam_{s}"), f"thanggiang_{s}_vit_tayđon:1", f"thanggiang_{s}_daioc_tayđon:1"]
        members += [f"ubolt_{s}{i}_daioc_{k}:1" for i in (1, 2) for k in ("p", "t")]
        add("joint.rigid_group", occurrences=members)
    add("joint.rigid_group", occurrences=[occ("tayservo_g"), "tayservo_bulongM8:1", "tayservo_daiocM8:1"])
    O = lambda o, p, z=(0,0,1), x=(1,0,0): {"occurrence": o, "point": p, "z": list(z), "x": list(x)}
    for sx in (1, -1):
        s = sfx(sx)
        kp = [sx*KX, 0, PIN_Y]
        add("joint.as_built", type="revolute", a=occ("Ground"), b=occ(f"cam_{s}"),
            at=O(occ(f"cam_{s}"), kp), name=f"chotlai_{s}", limits=[[-40, 40]])
    for sx in (1, -1):
        s = sfx(sx)
        add("joint.as_built", type="revolute", a=occ(f"cam_{s}"), b=occ(f"banhxe_{s}"),
            at=O(occ(f"banhxe_{s}"), [sx*HUB_X, 0, AXLE_Y], z=(1,0,0), x=(0,1,0)), name=f"truc_banh_{s}")
    add("joint.as_built", type="revolute", a=occ("Ground"), b=occ("tayservo_g"),
        at=O(occ("tayservo_g"), [0, -80, SPLINE_Y]), name="servo")
    for sx in (1, -1):
        s = sfx(sx)
        add("joint.as_built", type="ball", a=occ("tayservo_g"), b=occ(f"giang_{s}"),
            at=O(occ(f"giang_{s}"), [0, -TIP_Z, TIP_Y[sx]]), name=f"rotin_servo_{s}")
        add("joint.as_built", type="ball", a=occ(f"cam_{s}"), b=occ(f"giang_{s}"),
            at=O(occ(f"giang_{s}"), [sx*KX, -stage2.ARM_LEN, EYE_Y]), name=f"rotin_camlai_{s}")

if __name__ == "__main__":
    mv = build()
    joints()
    add("joint.solve")
    add("joint.list", quiet=False)
    save("stage3_joints.json")
    print({k: len(v) for k, v in mv.items()})
