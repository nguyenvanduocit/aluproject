# Stroller Drive — module 2 bánh kẹp vào xe đẩy em bé

Dự án con của aluproject, dựng bằng SolidCraft. Bản three.js + Rapier trước đây đã bỏ ngày 2026-12-05; muốn xem lại thì `git show aa82c90` (commit snapshot ngay trước khi xoá) hoặc `git revert 66a487d` (commit xoá).

```bash
python3 tools/build.py rc-tow-robot                  # (chạy từ gốc aluproject) dựng, kiểm va chạm, xuất STEP/GLB/DXF, so DXF với bản phát hành
python3 tools/build.py rc-tow-robot --sweep          # thêm: quét va chạm cả hành trình lái (~8 phút)
python3 tools/build.py rc-tow-robot --update-drawings   # ghi DXF mới vào drawings/ (bản đưa tiệm cắt laser)
python3 tools/rig.py rc-tow-robot                    # chạy cơ cấu lái bằng BoneDry: ảnh 8 khung, GLB có animation, MJCF/URDF vào out/rig/
python3 tools/serve.py                               # xem mô hình: http://localhost:8765/viewer/
```

Cách cài `solidcraft-cli` và cấu trúc kho chung xem README ở gốc. Đầu ra nằm ở `projects/rc-tow-robot/out/` (không commit).

## Thư mục

| | |
|---|---|
| `stage1.py` | khung nhôm 2020, ke góc, vít M5 + T-nut, khay, pin, mạch |
| `stage2.py` | phía xe đẩy (chân, ke L, cùm ống), bát U, chốt lái, cam lái, trục motor, bánh, bulong chữ U, servo, tay servo, thanh giằng |
| `stage3.py` | gom component, khớp (chốt lái, trục bánh, servo, rotin) |
| `plates.py` | 3 tấm cắt laser dựng từ sketch, xuất DXF từ chính sketch đó |
| `project.py` | điểm vào cho `tools/build.py` (va chạm đã biết, danh sách tấm, hành trình quét) |
| `viewer.json` | tiêu đề và nhóm chi tiết cho trang xem |
| `drawings/*.dxf` | bản đưa tiệm cắt laser |
| `forma/` | đầu ra Forma cũ của 3 tấm (`.forma`, STEP, GLB, PNG), giữ để tham khảo khi làm model |

Chi tiết dùng chung nằm ở `models/` (ke góc, T-nut, thanh 2020, CAD servo DS5160). **Số liệu thiết kế nằm trong `stage*.py` và `plates.py`** (đơn vị mm, khung A: X trái, Y lên, Z phía trước).

## Nguyên tắc

Mọi chi tiết đều phải **mua sẵn được** (tiệm kim khí, Shopee, kit kart, phụ tùng xe cân bằng), **cắt laser từ DXF** (không phay/tiện), hoặc **mang ra tiệm hàn**.

## Thiết kế

### Phần lắp lên xe (đồ mua sẵn)
- Thanh nhôm 2020 dài 600 mm nằm ngang dưới 2 chân trước. Đáy ống chân đứng trên mặt thanh.
- Mỗi chân: 1 **ke L thép mạ kẽm 50×50** (bắt xuống rãnh thanh 2020 bằng M5×10 + long đen + T-nut) và 1 **cùm ống có đệm cao su Ø22 ren M8** ôm ống chân, bắt vào ke L bằng bu lông M8×16.

### Module dẫn động
- Khung 2020 (410 × 240, lòng 360 × 265 cho khay) bắt cứng dưới thanh kẹp bằng 12 ke góc nhôm đúc; mỗi bên có 1 trụ 2020 dài 81 mm mang **bát chữ U** giữ chốt lái M10×65.
- Bát chữ U tự làm: 1 tấm lưng + 2 tai thép 3 mm cắt laser (`drawings/u-back.dxf`, `drawings/u-ear.dxf`), hàn thành chữ U, lòng 44 mm.
- **Khay nhôm 3 mm** 360×265 (`tray.dxf`) bắt dưới khung. Pin và mạch nằm trên khay; servo lái treo dưới khay, thân lọt lên qua khe.
- **Bánh:** motor hub Ø160 trục một bên. Trục cụt Ø17 của cam lái nằm đè lên trục motor Ø16, cột bằng 2 bulong chữ U M6 (lòng 20), không hàn.
- **Lái:** servo DSSERVO DS5180 (80 kg·cm) + tay servo nhôm 18T (lỗ cách tâm 65), 2 thanh giằng (ty ren M8 + rotin M8 ren phải/trái). Cam lái lắp lộn ngược, đổi bên, để tay đòn chĩa ra trước.

## Kết quả kiểm tra (SolidCraft 0.54.1)

- 169 cặp chi tiết: **0 va chạm mới**; 2 mục đã biết (xem dưới).
- Góc lái giải từ khớp 3D trùng công thức 2D cũ đến 2 chữ số thập phân (tay servo ±40° → 35,09° / 25,08°).
- BoneDry (`tools/rig.py`, khớp đọc thẳng từ `assembly.json`) giải lại vòng lái: servo ±39,99° → cam lái 35,09° / 25,08°, khớp SolidCraft; sai số khép vòng ≤ 0,14 mm (ở 480 fps; 30 fps thì servo trễ ~5° và vòng hở tới 2,9 mm).
- 19 lỗ ở 3 tấm DXF trùng bản cũ về vị trí và đường kính; đường viền là cung tròn thật.

## Đã sửa so với bản three.js cũ

- **Tay servo** phải ôm vào then hoa: bản cũ đặt nằm dưới đầu trục (chỉ chạm một điểm).
- **Tai servo** trong STEP dày ~4,25 mm (spec cũ ghi 2,5 mm); mặt tai hạ 0,2 mm cho phẳng với đáy khay; đai ốc M4 đặt dưới tai ở y = 142,7.
- **Vít M5** đổi ×12 → ×10 (ke L) và ×10 → ×8 (bát U) vì chạm đáy rãnh 2020. Độ sâu rãnh là số tôi ước lượng, cần đối chiếu thanh 2020 thật.
- **Bu lông cùm ống** M8×20 → M8×16 (×20 chọc qua vòng vào đệm cao su).

## Việc còn mở

- **Pin đè đầu vít M4 sau của servo** (vít ở z = 98, pin bắt đầu từ z = 98, chồng 3,5 mm). Cần dịch pin hoặc dùng vít chìm. `project.py` đang cho phép va chạm này để bản dựng không fail.
- **Lái ≥ ~16°: báo thanh giằng trái chạm bulong tay đòn.** Nghi là do viên bi rotin dính liền vỏ nên không xoay quanh bulong; cần tách bi khỏi vỏ rồi quét lại (`--sweep`).
- **Chưa có mô phỏng xe chạy** (Rapier cũ đã bỏ): dốc 10°, gờ 4 cm, quay vòng. Đã có `out/rig/rig.mjcf` (BoneDry, giữ vòng lái kín) để thử trong MuJoCo; khối lượng đang tính theo một mật độ chung nên cần gán vật liệu trước khi tin số. Hướng khác: `motion.simulate` của SolidCraft. Chưa kiểm tra có xử lý bánh lăn có ma sát không.
- **Chưa có** bảng vật tư (BOM) tự động (SolidCraft có `assembly.bom`), nút "lắp vào xe", mô hình xe đẩy.
- **Đo trên xe thật:** đường kính ống chân (22), khoảng cách 2 chân (420), độ cao đáy chân (190), đường kính 2 trục motor/cam lái và lòng bulong chữ U.
