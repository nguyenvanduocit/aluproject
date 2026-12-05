import math, os
from lib import *
from hardware import *
import stage1

PIN_Y = 96.5          # tâm chốt lái / trục cụt
KX, UBASE, EAR_T, EAR_W, EAR_GAP = 233, 205, 3, 50, 44
HUB_X, AXLE_Y = 332, 80
EAR_BOT_TOP = PIN_Y - EAR_GAP/2       # 74.5 (mặt trong tai dưới)
EAR_TOP_BOT = PIN_Y + EAR_GAP/2       # 118.5
U_H = EAR_GAP + 2*EAR_T               # 50
ARM_Y0, ARM_T = 112.5, 4              # tay đòn y∈[112.5,116.5]
ARM_LEN = 85
STUB_D, TUBE_OD, TUBE_LEN = 17, 22, EAR_GAP - 3

def sgn_box(name, sx, x0, x1, y0, y1, z0, z1, **kw):
    a, b = sorted((sx*x0, sx*x1))
    box(name, [a, y0, z0], [b, y1, z1], **kw)

def join_box(target, sx, x0, x1, y0, y1, z0, z1):
    a, b = sorted((sx*x0, sx*x1))
    lo, hi = [a, y0, z0], [b, y1, z1]
    lo_sc = [lo[0], -hi[2], lo[1]]; hi_sc = [hi[0], -lo[2], hi[1]]
    add("solid.box", length=hi_sc[0]-lo_sc[0], width=hi_sc[1]-lo_sc[1], height=hi_sc[2]-lo_sc[2],
        corner=lo_sc, operation="join", targets=[target])

def join_cyl(target, d, h, base, axis):
    add("solid.cylinder", diameter=d, height=h, base=P(*base), axis=V(axis), operation="join", targets=[target])

def sfx(sx): return "L" if sx > 0 else "R"

def washer(label, size, seat, h):
    add("parts.insert", family="washer", size=size, point=P(*seat), direction=V(h), name=label)

def stroller_side():
    for sx in (1, -1):
        s = sfx(sx)
        # chân xe đẩy Ø22 (chỉ để thấy chỗ kẹp)
        cyl(f"chan_{s}", 22, 220, [sx*210, 190, 0], [0,1,0])
        # ke L thép 50×50×40×4
        flange = 210 + 12.5 + 2 + 12        # 236.5
        sgn_box(f"keL_{s}", sx, flange, flange+4, 190, 240, -20, 20)
        join_box(f"keL_{s}", sx, flange, flange+50, 190, 194, -20, 20)
        # lỗ M5 (xuống thanh 2020) và M8 (cùm ống)
        bx = flange + 50 - 15                 # 271.5
        cut_cyl([f"keL_{s}"], 5.5, 5, [sx*bx, 189, 0], [0,1,0])
        cut_cyl([f"keL_{s}"], 8.5, 6, [sx*(flange-1), 218, 0], [sx,0,0])
        # bu lông M5 + long đen xuống T-nut khe trên thanh kẹp
        washer(f"keL_{s}_longden_M5", "M5", [sx*bx, 194, 0], [0,1,0])
        screw(f"keL_{s}_vit_M5", "button_head_cap_screw", "M5", 10, [sx*bx, 195, 0], [0,1,0])
        tnut(f"keL_{s}_tnut", [sx*bx, 195, 0], [0,1,0], [1,0,0], plate=5)
        # cùm ống: vòng thép + đệm cao su + gờ ren M8
        cyl(f"cum_{s}", 29, 20, [sx*210, 208, 0], [0,1,0])
        cut_cyl([f"cum_{s}"], 25, 22, [sx*210, 207, 0], [0,1,0])
        cyl(f"cum_dem_{s}", 25, 20, [sx*210, 208, 0], [0,1,0])
        cut_cyl([f"cum_dem_{s}"], 22, 22, [sx*210, 207, 0], [0,1,0])
        cyl(f"cum_gor_{s}", 12, 12, [sx*(210+14.5), 218, 0], [sx,0,0])
        cut_cyl([f"cum_gor_{s}"], 8, 13, [sx*(210+14), 218, 0], [sx,0,0])
        # bu lông M8×16 + long đen qua cánh đứng vào gờ
        washer(f"keL_{s}_longden_M8", "M8", [sx*(flange+4), 218, 0], [sx,0,0])
        screw(f"keL_{s}_bulong_M8", "hex_bolt", "M8", 16, [sx*(flange+4+1.6), 218, 0], [sx,0,0])

def steering_and_wheels():
    for sx in (1, -1):
        s = sfx(sx)
        # ---- bát chữ U: lưng + 2 tai (hàn) ----
        n = f"batU_{s}"
        sgn_box(n, sx, UBASE, UBASE+EAR_T, PIN_Y-U_H/2, PIN_Y+U_H/2, -EAR_W/2, EAR_W/2)
        for y0 in (PIN_Y-U_H/2, EAR_TOP_BOT):
            join_box(n, sx, UBASE+EAR_T, KX, y0, y0+EAR_T, -22, 22)
            join_cyl(n, 44, EAR_T, [sx*KX, y0, 0], [0,1,0])
        for y in (PIN_Y-12, PIN_Y+12):
            cut_cyl([n], 5.5, 5, [sx*(UBASE-1), y, 0], [sx,0,0])
        cut_cyl([n], 10.5, U_H+2, [sx*KX, PIN_Y-U_H/2-1, 0], [0,1,0])
        # vít M5 + T-nut vào rãnh ngoài của trụ 2020 (rãnh chạy dọc Y)
        for y in (PIN_Y-12, PIN_Y+12):
            seat = [sx*(UBASE+EAR_T), y, 0]
            cut = None
            screw(f"{n}_vit_{int(y)}", "button_head_cap_screw", "M5", 8, seat, [sx,0,0])
            tnut(f"{n}_tnut_{int(y)}", seat, [sx,0,0], [0,1,0])
        # ---- chốt lái M10×65 + long đen + đai ốc ----
        washer(f"chotlai_{s}_longden", "M10", [sx*KX, EAR_TOP_BOT+EAR_T, 0], [0,1,0])
        screw(f"chotlai_{s}_bulong", "hex_bolt", "M10", 65, [sx*KX, EAR_TOP_BOT+EAR_T+2, 0], [0,1,0])
        add("parts.insert", family="hex_nut", size="M10", point=P(sx*KX, PIN_Y-U_H/2, 0), direction=V([0,-1,0]), name=f"chotlai_{s}_daioc")
        # ---- cam lái (kit kart): ống + trục cụt + tay đòn ----
        k = f"camlai_{s}"
        cyl(k, TUBE_OD, TUBE_LEN, [sx*KX, PIN_Y-TUBE_LEN/2, 0], [0,1,0])
        stub_end = (HUB_X - 22) - 3          # 307
        join_cyl(k, STUB_D, stub_end - (KX+TUBE_OD/2-1), [sx*(KX+TUBE_OD/2-1), PIN_Y, 0], [sx,0,0])
        join_box(k, sx, KX-12, KX+12, ARM_Y0, ARM_Y0+ARM_T, 0, ARM_LEN)
        join_cyl(k, 22, ARM_T, [sx*KX, ARM_Y0, ARM_LEN], [0,1,0])
        cut_cyl([k], 10.2, ARM_T+2, [sx*KX, ARM_Y0-1, ARM_LEN], [0,1,0])
        cut_cyl([k], 10.5, TUBE_LEN+2, [sx*KX, PIN_Y-TUBE_LEN/2-1, 0], [0,1,0])
        # tấm đệm Ø22 dày 1.5 trên/dưới ống cam lái
        for nm, y0 in (("tren", EAR_TOP_BOT-1.5), ("duoi", EAR_BOT_TOP)):
            wn = f"camlai_{s}_dem_{nm}"
            cyl(wn, 22, 1.5, [sx*KX, y0, 0], [0,1,0])
            cut_cyl([wn], 10.5, 3, [sx*KX, y0-0.5, 0], [0,1,0])
        # ---- trục motor Ø16 một bên + bánh hub Ø160 ----
        axle_in = HUB_X - 22
        cyl(f"trucmotor_{s}", 16, 50, [sx*(axle_in-50), AXLE_Y, 0], [sx,0,0])
        w = f"banh_{s}"
        cyl(w, 160, 54, [sx*(HUB_X-27), AXLE_Y, 0], [sx,0,0])
        cut_cyl([w], 124, 56, [sx*(HUB_X-28), AXLE_Y, 0], [sx,0,0])
        join_cyl(w, 124, 44, [sx*(HUB_X-22), AXLE_Y, 0], [sx,0,0])
        # ---- 2 bulong chữ U M6 ôm trục motor + trục cụt ----
        clamp_cx = ((axle_in-50) + stub_end)/2
        ubR, ud = 13, 6
        for i, dx in enumerate((-12.5, 12.5)):
            cx = sx*(clamp_cx+dx)
            u = f"ubolt_{s}{i+1}"
            add("solid.torus", major=ubR, minor=ud/2, center=[0,0,0], body_name=u)
            move([u], M(RY, (cx, 0, AXLE_Y)))
            box(f"{u}_cut", [cx-10, AXLE_Y+0.01, -20], [cx+10, 100, 20])
            add("solid.combine", operation="cut", target=u, tools=[f"{u}_cut"])
            for zz in (-ubR, ubR):
                join_cyl(u, ud, 120-AXLE_Y, [cx, AXLE_Y, zz], [0,1,0])
            pl = f"{u}_banma"
            box(pl, [cx-10, 105, -20], [cx+10, 110, 20])
            for zz in (-ubR, ubR):
                cut_cyl([pl], 6.5, 7, [cx, 104, zz], [0,1,0])
            for zz in (-ubR, ubR):
                add("parts.insert", family="hex_nut", size="M6", point=P(cx, 110, zz), direction=V([0,1,0]), name=f"{u}_daioc_{'p' if zz>0 else 't'}")

def servo_linkage():
    TRAY_BOT = 147
    SV_Z = 60.5; TY = 146.3
    # --- servo: nạp STEP của hãng rồi đặt (CAD -> A: (z, -y+Ty, x+Tz))
    add("file.insert_step", path=os.path.join(MODELS, "servo", "DS5160SSG.stp"))
    Rsv = [[0,0,1],[-1,0,0],[0,-1,0]]
    for b in ("SG-YOUYI", "ZK-LV-YOUYI", "DG-YOUYI", "GE"):
        move([b], M(Rsv, (0, -SV_Z, TY)))
    # vít M4 + đai ốc giữ tai servo
    for ex in (1, -1):
        for ez in (1, -1):
            x, z = ex*8.5, SV_Z + ez*37.5
            screw(f"servo_vitM4_{ex}_{ez}", "socket_head_cap_screw", "M4", 12, [x, 150, z], [0,1,0])
            add("parts.insert", family="hex_nut", size="M4", point=P(x, 142.7, z), direction=V([0,-1,0]), name=f"servo_daiocM4_{ex}_{ez}")
    # --- tay servo nhôm 18T (dày 5), lỗ ngoài cách trục 65
    SHAFT_Z, HORN_R = 80, 65
    spline_y = TY - 23.7
    hy0, hy1 = spline_y, spline_y+5          # tay ôm phần then hoa, mặt dưới ngang đầu trục
    box("tayservo", [-9, hy0, SHAFT_Z-HORN_R], [9, hy1, SHAFT_Z+12])
    join_cyl("tayservo", 14, 5, [0, hy0, SHAFT_Z-HORN_R], [0,1,0])
    cut_cyl(["tayservo"], 8.2, 7, [0, hy0-1, SHAFT_Z-HORN_R], [0,1,0])
    cut_cyl(["tayservo"], 8, 7, [0, hy0-1, SHAFT_Z], [0,1,0])
    # --- thanh giằng: rotin M8 + ty ren M8 + 2 đai ốc hãm
    tipZ = SHAFT_Z - HORN_R                       # 15
    horn_bot = hy0
    tip_y = {1: horn_bot-1-6, -1: horn_bot-1-12-1-6}
    eye_y = ARM_Y0 - 1 - 6                        # 105.5 (tâm bi), đáy tay đòn cách 1 mm
    for sx in (1, -1):
        s = sfx(sx)
        A = [0, tip_y[sx], tipZ]
        B = [sx*KX, eye_y, ARM_LEN]
        d = [B[i]-A[i] for i in range(3)]; L = math.sqrt(sum(c*c for c in d)); u = [c/L for c in d]
        t = f"thanggiang_{s}"
        # mắt rotin (vành Ø24, bi Ø15.875×12 khoan Ø8.2) ở 2 đầu
        for nm, C in (("a", A), ("b", B)):
            en = f"{t}_{nm}"
            cyl(en, 24, 9, [C[0], C[1]-4.5, C[2]], [0,1,0])
            join_cyl(en, 15.9, 12, [C[0], C[1]-6, C[2]], [0,1,0])
            cut_cyl([en], 8.2, 14, [C[0], C[1]-7, C[2]], [0,1,0])
        # thân rotin (vai Ø12.5 dài 25 từ mép vành) và ty ren giữa
        for nm, C, sg in (("a", A, 1), ("b", B, -1)):
            en = f"{t}_{nm}"
            st = addv(C, mul(u, sg*11))
            join_cyl(en, 12.5, 25, st, mul(u, sg))
            cut_cyl([en], 8, 12.5, addv(C, mul(u, sg*(36-12))), mul(u, sg))
        rs = addv(A, mul(u, 24)); rl = L - 48
        cyl(f"{t}_tyren", 8, rl, rs, u)
        # rotin a + ty ren + rotin b ăn khớp ren thành một khối (đai ốc hãm vẫn là món rời)
        add("solid.combine", operation="join", target=f"{t}_a", tools=[f"{t}_tyren", f"{t}_b"], touching="one_body")
        add("body.rename", body=f"{t}_a", name=t)
        for nm, st in (("1", addv(A, mul(u, 36))), ("2", addv(B, mul(u, -41)))):
            cyl(f"{t}_daioc{nm}", 14.8, 5, st, u)
            cut_cyl([f"{t}_daioc{nm}"], 8, 7, addv(st, mul(u, -1)), u)
        # M8×30 qua tay đòn: đầu trên, ê-cu khoá dưới bi
        screw(f"{t}_vit_tayđon", "button_head_cap_screw", "M8", 30, [sx*KX, ARM_Y0+ARM_T, ARM_LEN], [0,1,0])
        add("parts.insert", family="hex_nut", size="M8", point=P(sx*KX, eye_y-6, ARM_LEN), direction=V([0,-1,0]), name=f"{t}_daioc_tayđon")
    # bu lông M8×40 qua 2 rotin và tay servo (đầu dưới, đai ốc trên)
    screw("tayservo_bulongM8", "socket_head_cap_screw", "M8", 40, [0, tip_y[-1]-6-1, tipZ], [0,-1,0])
    add("parts.insert", family="hex_nut", size="M8", point=P(0, hy1, tipZ), direction=V([0,1,0]), name="tayservo_daiocM8")

if __name__ == "__main__":
    import lib
    lib.cmds.clear()
    stage1.build_frame(); stage1.build_brackets(); stage1.build_tray_and_loads()
    stroller_side(); steering_and_wheels(); servo_linkage()
    save("stage2.json")
