# Stroller Drive — module 2 bánh kẹp vào xe đẩy em bé (mô phỏng 3D + bản chi tiết)

Three.js (hình ảnh) + Rapier (vật lý, va chạm). Mọi bộ phận đều có khối va chạm (collider) thật.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # bộ kiểm tra vật lý + hình học, chạy không cần trình duyệt
npm run drawings  # xuất bản vẽ SVG/DXF ra drawings/
npm run forma:plates  # dựng khay pin, tấm lưng và tai bát chữ U bằng Forma
```

Lệnh `forma:plates` đọc cùng biên dạng và tọa độ lỗ mà bản vẽ DXF sử dụng, rồi
xuất GLB, STEP dạng mặt phẳng tam giác, PNG bốn góc nhìn và mã Forma vào
`forma-output/`. Lệnh kiểm tra độ kín, số lỗ xuyên và sai số thể tích so với
bản vẽ. Dùng `npm run forma:tray` để chỉ xuất khay hoặc
`npm run forma:plates -- u-ear` để chỉ xuất tai bát. Dùng DXF trong `drawings/`
để đặt cắt laser và xem ghi chú lắp hàn trong bản vẽ.

Tab **CAD** trên trang chi tiết tải model Forma để xoay và thu phóng, kèm nút
tải STEP và DXF. `npm run dev` và `npm run build` tự xuất model cho web.

Tab **Vật lý** chạy thử trọng lực với một thân Rapier cho mỗi mục linh kiện
trong module. Chọn một mục để giữ cố định hoặc tháo, rồi thả cụm và đọc độ dịch
chuyển. Các cụm được mô hình hóa thành một mục, như bát chữ U đã hàn, di chuyển
cùng nhau. Bài thử tạo khớp cứng, khớp quay và khớp cầu từ các mối lắp, và ngắt mối
bắt vít khi thiếu vít hoặc đai ốc tương ứng. Vít song song được đếm riêng.
Collider dùng hình bao lồi hoặc hộp. Tiếp xúc nội bộ giữa các chi tiết còn nối
với nhau được bỏ qua để hình bao xấp xỉ không tạo lực giả. Mô hình chưa tính
ren, lực siết hoặc tải phá hỏng. Chế độ mô phỏng lái dùng cấu hình vật lý riêng.

## Bản chi tiết (`/detail.html`)
Toàn bộ kích thước nằm trong **`src/design/spec.js`** (đơn vị mm). Từ đó sinh ra 3 thứ:
mô hình 3D chi tiết (có ốc vít), khối va chạm cho mô phỏng, và bản vẽ gia công.
**Cần đo xe thật rồi sửa:** `legD` (đường kính ống chân trước), `legSpacing` (khoảng cách 2 chân), `legBottomY` (chiều cao đáy chân khi tháo bánh xoay).

Trang chi tiết có: tháo rời (exploded), mặt cắt, bấm vào chi tiết để xem vật liệu/kích thước/ghi chú, tab **CAD** (xem model và tải STEP/DXF) và tab **Vật tư** (đếm đủ ốc vít, T-nut, ke góc).
`npm run drawings` xuất mọi bản vẽ ra thư mục `drawings/`.

**Nguyên tắc:** mọi chi tiết đều phải mua sẵn được (tiệm kim khí, Shopee, kit kart, phụ tùng xe cân bằng), đặt cắt laser từ file DXF trong `drawings/` (không phải phay/tiện), hoặc mang ra tiệm hàn.

### Phần lắp lên xe (đồ mua sẵn)
- Thanh nhôm 2020 dài 600 mm nằm ngang dưới 2 chân trước (đủ dài để cánh ke L và vít M5 nằm hẳn trên thanh). Đáy ống chân đứng trên mặt thanh.
- Mỗi chân dùng 1 **ke L thép mạ kẽm 50×50** (bắt xuống rãnh thanh 2020 bằng M5 + T-nut) và 1 **cùm ống có đệm cao su Ø22 ren M8** ôm ống chân, bắt vào ke L bằng bu lông M8.

### Module dẫn động
- Khung 2020 bắt cứng dưới thanh kẹp bằng ke góc. Mỗi bên có 1 trụ 2020 dài 62 mm mang **bát chữ U** giữ chốt lái M10×65. Cam lái mua lẻ thường không kèm bát này, nên tự làm: 1 tấm lưng + 2 tai thép 3 mm cắt laser (`u-back.dxf`, `u-ear.dxf`), hàn thành chữ U, lòng 44 mm.
- **Khay nhôm 3 mm** 360×265 (cắt laser, `tray.dxf`) bắt dưới khung, nằm gọn trong khung 2020 và giữa 2 trụ lái. Pin và mạch nằm **trên** khay, trong lòng khung, buộc bằng dây dán; dưới gầm chỉ còn tay servo và thanh giằng (thấp nhất ~82 mm). Servo lái bắt thẳng dưới khay: thân lọt lên qua lỗ chữ nhật, 4 tai bắt bằng M4.
- **Lắp vào xe thật:** khung module nằm hết phía trước chân xe (thanh ngang sau ở z −50 mm), để chừa chỗ cho giỏ đồ ngay sau chân. Kiểm tra bằng `node test/fit.mjs`; trang chi tiết có nút "Lắp vào xe".
- **Bánh:** motor hub Ø160 trục một bên, kiểu xe cân bằng. Trục Ø16, dây ra ở đầu trục.
- **Cam lái nối thẳng vào trục motor, không hàn:** chốt lái đặt thấp (tâm 96.5 mm) để trục cụt Ø17 của kit nằm đè ngay lên trục motor Ø16, hai trục song song. Cắt trục cụt dừng cách mặt motor 3 mm.
  Cột 2 trục bằng **2 bulong chữ U M6 lòng 20 mm (loại cho ống phi 21)**, có kèm bản mã: chữ U ôm dưới trục motor, 2 chân đi lên hai bên trục cụt, bản mã và đai ốc nằm trên. Bánh đè trục motor lên trục cụt nên tải đứng truyền thẳng qua chỗ tiếp xúc; bulong chữ U chỉ giữ trục không trượt, không xoay. Trục có mặt vát thì cho mặt vát áp lên trục cụt.
  ⚠ Mua motor, cam lái và bulong chữ U trước, đo đường kính 2 trục và lòng chữ U, sửa `axleUBolt` / `tubeY` trong `spec.js`.
- **Lái:** tay đòn của kit hàn vuông góc với trục cụt. Cam lái lắp **lộn ngược và đổi bên** (cam phải cho bánh trái, cam trái cho bánh phải), nên tay đòn chĩa thẳng ra **trước** và nằm trên trục cụt. Phía sau chân xe để trống cho giỏ đồ.
  - Hình 3D của servo lấy thẳng từ file CAD (STEP) của hãng (`cad/DS5160SSG.stp`, cùng thân với DS5180), chuyển bằng `node scripts/step-to-mesh.mjs`.
  - Servo DSSERVO DS5180 (80 kg·cm ở 8.4 V, bản 180°, trục 18T; cấp nguồn bằng mạch hạ áp 36V→8.4V ≥ 10 A) bắt dưới khay pin (lỗ M4 cách nhau 75×17 theo bản vẽ hãng), trục ở z +80 mm.
  - Tay servo nhôm 18T (lỗ cách tâm 65 mm) + servo saver 18T chĩa về phía sau. Đầu tay nằm sau đường nối 2 lỗ tay đòn 70 mm, gần trục bánh. Kết quả: bánh trong 35°, bánh ngoài 25.0° (Ackermann lý tưởng 24.6°).
  - 2 thanh giằng: ty ren M8, mỗi thanh có 1 rotin cái SI8 ren phải và 1 rotin ren trái (ISO 12240-4), cùng 2 đai ốc hãm. Hai rotin chồng dưới đầu tay servo trên một vít M8; lỗ ngoài của tay servo phải khoan rộng lên Ø8.2. Tổng mô-men lái khoảng 10 N·m chia cho 2 bánh; mô phỏng thấy từ 60 kg·cm trở lên là lái đủ góc ở tải 35 kg.
  - Mô phỏng tính góc từng bánh đúng theo hình học thanh giằng này (`src/design/linkage.js`).
- Kết quả mô phỏng: lái tối đa 35° (bánh trong) / 25.3° (bánh ngoài; Ackermann lý tưởng là 24.6°); xe quay một vòng đường kính khoảng 2.4 m. Lên được dốc 10° với 12 kg, qua gờ 4 cm. Scrub 87 mm.
- Trong mô phỏng, servo được mô phỏng bằng động cơ khớp giới hạn mô-men đúng bằng mô-men servo truyền qua tay đòn; thanh giằng chỉ là hình ảnh, vẽ theo góc lái.

## Phím
W/S tiến/lùi · A/D rẽ · Space phanh · C hiện collider · X ẩn xe đẩy để xem module · G gyro · V đổi camera (chase / module / orbit / top) · R reset.

## An toàn khi làm thật
Tự dừng khi mất sóng, giới hạn tốc độ ở mức đi bộ (≤ 5 km/h), tăng ga từ từ, phanh điện khi nhả ga, có công tắc ngắt khẩn cấp trên tay đẩy.
