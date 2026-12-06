"""Dự án rc-tow-robot: module dẫn động 2 bánh kẹp vào xe đẩy em bé. Được tools/build.py nạp."""
import lib, stage3, plates as plates_mod

TITLE = "Module dẫn động 2 bánh"

def assembly():
    stage3.build(); stage3.joints(); lib.add("joint.solve")

# Va chạm đã biết (không làm hỏng bản dựng); trả về lý do hoặc None.
def known(a, b):
    if {a, b} == {"SG-YOUYI", "GE"}:
        return "nội bộ file STEP servo của hãng (vỏ và bánh răng chồng nhau)"
    if "pin_36V" in (a, b) and (b if a == "pin_36V" else a).startswith("Body"):
        return "pin đè đầu vít M4 sau của servo (lỗi thiết kế, cần dịch pin hoặc đổi vít chìm)"
    return None

# Tấm cắt laser: (tên khối trong plates.py, tên file trong drawings/)
PLATES = [("khay", "tray"), ("tai_batU", "u-ear"), ("lung_batU", "u-back")]
def plates(out_dir):
    plates_mod.OUT = out_dir; plates_mod.build()

# Chuyển động cho tools/rig.py (BoneDry): quay tay servo hết hành trình mỗi bên (servo +40° = rẽ phải), hai cam lái chạy theo thanh giằng
MOTIONS = [{"name": f"lai_{side}", "duration": 3.0, "actuate": [("servo", 0, deg)], "hold": ["truc_banh_L", "truc_banh_R"]}
           for side, deg in (("phai", 40), ("trai", -40))]

# Quét va chạm cả hành trình lái (build.py --sweep)
SWEEP = {"joint": "servo", "ranges": [(0, 40), (0, -40)], "step": 4}
