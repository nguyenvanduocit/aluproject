# aluproject

Kho thiết kế cơ khí / robot dựng bằng [SolidCraft](https://github.com/tangency-labs/solidcraft) (CAD 3D tham số, mã nguồn mở). Nhiều dự án nhỏ dùng chung **kho chi tiết**, **công cụ dựng** và **trang xem**.

```
aluproject/
├── models/                kho chi tiết dùng chung
│   ├── hardware.py          ke góc 2020, T-nut, vít M5
│   ├── profile2020.py       thanh nhôm 2020 + rãnh chữ T
│   └── servo/               CAD hãng: DS5160SSG.stp + bản vẽ
├── tools/
│   ├── build.py             dựng một dự án, kiểm va chạm, xuất STEP/GLB/DXF
│   ├── serve.py             server xem mô hình
│   ├── lib.py               hàm dựng script SolidCraft (toạ độ khung A, box, cylinder, move…)
│   └── dxfcmp.py            so DXF phát hành với DXF vừa dựng
├── viewer/                trang xem dùng chung (three.js, chạy được trên điện thoại)
└── projects/
    └── rc-tow-robot/      module dẫn động 2 bánh kẹp vào xe đẩy em bé
```

## Dùng

```bash
python3 tools/build.py rc-tow-robot            # dựng + kiểm va chạm + xuất vào projects/rc-tow-robot/out/
python3 tools/build.py rc-tow-robot --sweep    # thêm: quét va chạm cả hành trình (chậm)
python3 tools/serve.py                         # xem: http://localhost:8765/viewer/
```

`build.py` tự tải `solidcraft-cli` bản **0.54.1** (ghim) vào `tools/.tools/` bằng `gh` (macOS); đặt `SOLIDCRAFT_CLI` để dùng bản có sẵn.

## Thêm dự án mới

1. Tạo `projects/<tên>/project.py` với:
   - `assembly()` — thêm lệnh SolidCraft vào `lib.cmds` (dùng `lib`, `hardware`, `profile2020`);
   - `known(a, b)` — trả lý do nếu cặp va chạm đó là đã biết, nếu không trả `None`;
   - tuỳ chọn: `PLATES` + `plates(out_dir)` (tấm cắt laser xuất DXF), `SWEEP` (khớp cần quét).
2. Tạo `projects/<tên>/viewer.json`: `title`, `model` (mặc định `out/assembly.glb`), `groups` (`id`, `name`, `color`, `re` = regex tên chi tiết). Không có `groups` thì viewer gom hết vào một nhóm.
3. `python3 tools/build.py <tên>` rồi mở `http://localhost:8765/viewer/?p=<tên>`.

Chi tiết dùng lại ở nhiều dự án thì đưa vào `models/`, không để trong thư mục dự án. Khi `import`, thứ tự tìm là dự án → `models/` → `tools/`.

## Nguyên tắc

- Mọi chi tiết phải **mua sẵn được**, **cắt laser từ DXF** hoặc **mang ra tiệm hàn**: không phay, không tiện.
- Chi tiết có CAD của hãng thì nạp file STEP của hãng; số đo nào chưa có thì ghi rõ là giả định (ví dụ độ sâu rãnh 2020 trong `models/profile2020.py`).
- Toạ độ khung A: X trái, Y lên, Z phía trước. SolidCraft dùng X = A.x, Y = −A.z, Z = A.y (phép quay, không phản chiếu).
