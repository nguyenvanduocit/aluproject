"""Thanh nhôm định hình 2020 (khe T-slot 6): thanh mẫu 20×20, 4 rãnh chữ T, lỗ giữa Ø4.2.

templates({"tên": chiều dài, ...}) tạo mỗi thanh mẫu dọc theo trục Z của SolidCraft, rồi cắt rãnh
một lần cho tất cả. Sau đó dùng `move(..., copy=True)` để đặt các bản sao.

Số đo rãnh là ước lượng (độ sâu rãnh, bề rộng đáy), chưa đối chiếu với thanh thật hay bản vẽ nhà
sản xuất. Khi chọn nhà cung cấp cụ thể thì sửa SLOT cho khớp."""
from lib import *

SLOT = [(-3.1, 10.5), (3.1, 10.5), (3.1, 8.2), (5.4, 8.2), (5.4, 6.0),
        (2.6, 3.4), (-2.6, 3.4), (-5.4, 6.0), (-5.4, 8.2), (-3.1, 8.2)]

def _rot(p, k):
    x, y = p
    for _ in range(k): x, y = -y, x
    return [round(x, 3), round(y, 3)]

def templates(lengths):
    for n, L in lengths.items():
        add("solid.box", length=20, width=20, height=L, corner=[-10, -10, 0], body_name=n)
    add("sketch.create", plane="XY", name="Profile2020")
    for k in range(4):
        add("sketch.line", points=[_rot(p, k) for p in SLOT], closed=True)
    add("sketch.circle.center", center=[0, 0], diameter=4.2)
    add("sketch.finish")
    add("solid.extrude", distance=max(lengths.values()), operation="cut", targets=list(lengths))
