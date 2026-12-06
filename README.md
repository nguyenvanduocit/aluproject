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
│   ├── rig.py               gắn khớp + chuyển động bằng BoneDry, xuất ảnh 8 khung, GLB có animation, MJCF/URDF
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
python3 tools/rig.py rc-tow-robot              # sau build.py: chạy cơ cấu bằng BoneDry, xuất vào out/rig/
python3 tools/serve.py                         # xem: http://localhost:8765/  (trang chủ: tab Projects và tab Vật liệu)
```

**Thư viện model tải về** (`models/vendor/<nguồn>/`): `python3 tools/gallery.py` đổi STEP sang GLB và đo hộp bao, rồi mở tab **Vật liệu** ở trang chủ (`http://localhost:8765/#vat-lieu`) — ảnh thu nhỏ, bấm vào để xoay 3D, tải STEP/PDF. Mô tả từng món ở `models/vendor/<nguồn>/catalog.json`; thêm model mới thì thêm một dòng vào đó rồi chạy lại. `gallery/` là đầu ra sinh ra, không commit.

**Chat với Claude về chi tiết đang chọn:** viewer gửi lựa chọn (Shift/Ctrl+bấm hoặc nút "+ Chọn thêm" để chọn nhiều) tới `tools/serve.py`, server ghi `.selection.json`; hook `UserPromptSubmit` trong `.claude/settings.json` (`tools/selection_hook.py`) đưa nó vào ngữ cảnh mỗi lượt chat. Lựa chọn quá 1 giờ thì bị bỏ qua.

**Chuyển động, MJCF/URDF** (`tools/rig.py`, dùng [BoneDry](https://github.com/wrong-nebula/bonedry)): không khai báo khớp lần hai, script đọc `component.create`, `joint.rigid_group`, `joint.as_built` trong `out/assembly.json`, gộp mesh của `out/assembly.glb` theo component thành từng link (gốc toạ độ link đặt tại khớp nối với link cha), dựng cây khớp từ component grounded; khớp khép vòng thành `loop_connect`. Clip lấy từ `MOTIONS` trong `project.py`. Đầu ra `out/rig/`: `<clip>.bd` (script BoneDry đọc được), `<clip>_8f.png`, `<clip>.glb` (có animation), `rig.mjcf` (giữ vòng kín), `rig.urdf` (cây, bỏ vòng kín, xem `rig.export_loss_report.json`), `report.json`. Lưu ý: khối lượng/quán tính tính với một mật độ chung (`DENSITY` trong `project.py`, mặc định 2700), chưa đúng vật liệu thật; lint va chạm của BoneDry bỏ qua cặp link nối bằng khớp, nên không thay được `build.py --sweep`. BoneDry chưa có bản phát hành: script build từ commit ghim bằng `cargo` vào `tools/.tools/` (đặt `BONEDRY_BIN` để dùng bản có sẵn).

`build.py` tự tải `solidcraft-cli` bản **0.54.1** (ghim) vào `tools/.tools/` bằng `gh` (macOS); đặt `SOLIDCRAFT_CLI` để dùng bản có sẵn.

## Thêm dự án mới

1. Tạo `projects/<tên>/project.py` với:
   - `assembly()` — thêm lệnh SolidCraft vào `lib.cmds` (dùng `lib`, `hardware`, `profile2020`);
   - `known(a, b)` — trả lý do nếu cặp va chạm đó là đã biết, nếu không trả `None`;
   - tuỳ chọn: `PLATES` + `plates(out_dir)` (tấm cắt laser xuất DXF), `SWEEP` (khớp cần quét), `MOTIONS` (clip cho `tools/rig.py`).
2. Tạo `projects/<tên>/viewer.json`: `title`, `model` (mặc định `out/assembly.glb`), `groups` (`id`, `name`, `color`, `re` = regex tên chi tiết). Tuỳ chọn `blocks`: danh sách regex tên component (vd. `"^giang_"`) coi là một khối — bấm vào mô hình chọn cả khối (Alt+bấm: một chi tiết), "Tách rời" đẩy cả khối đi cùng nhau. Không có `groups` thì viewer gom hết vào một nhóm.
3. `python3 tools/build.py <tên>` rồi mở trang chủ, tab **Projects**, bấm thẻ dự án (hoặc `http://localhost:8765/viewer/?p=<tên>`). Tuỳ chọn: `description` trong `viewer.json` hiện trên thẻ; `projects/<tên>/thumb.png` là ảnh bìa (chụp từ viewer).

Chi tiết dùng lại ở nhiều dự án thì đưa vào `models/`, không để trong thư mục dự án. Khi `import`, thứ tự tìm là dự án → `models/` → `tools/`.

## Nguyên tắc

- Mọi chi tiết phải **mua sẵn được**, **cắt laser từ DXF** hoặc **mang ra tiệm hàn**: không phay, không tiện.
- Chi tiết có CAD của hãng thì nạp file STEP của hãng; số đo nào chưa có thì ghi rõ là giả định (ví dụ độ sâu rãnh 2020 trong `models/profile2020.py`).
- Toạ độ khung A: X trái, Y lên, Z phía trước. SolidCraft dùng X = A.x, Y = −A.z, Z = A.y (phép quay, không phản chiếu).
