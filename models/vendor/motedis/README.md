# Model CAD tải từ Motedis

Nguồn: Motedis "CAD & Info Database" — https://www.motedis.com/en/cad-database (tải miễn phí, không cần đăng nhập, link ZIP trực tiếp dưới `/shop/products_files/`). Tải ngày 2026-12-05. Điều khoản sử dụng của Motedis chưa được đọc: kiểm tra trước khi commit hoặc phát hành.

Mỗi thư mục = một món: `src.zip` (bản gốc), `files/` (STEP `.stp`/`.STEP` và ACIS `.sat` giải nén). File tải về là dữ liệu từ ngoài, không chạy gì trong đó.

"Đã đo" = nhập file STEP vào SolidCraft và đọc hộp bao (mm). Đo chỉ cho biết kích thước tổng, chưa so với bản vẽ hãng.

| Thư mục | Món (tên theo trang Motedis) | Đã đo |
|---|---|---|
| `motedis-profile-20x20-b-type-slot-6` | Profile 20x20 B-type slot 6, dài 1000 (`P20_N6_B`) | 1 body kín, 20 × 20 × 1000 |
| `Motedis_S6BHASNM4`, `Motedis_S6BHASNM5` | T-nut B-type slot 6, ren M4 / M5 | 11.5 × 5.7 × 4.2 (M4 và M5 là hai model khác nhau) |
| `Motedis_S6BHESNM4`, `Motedis_S6BHESNM5` | "Heavy slot nut" B-type slot 6, ren M4 / M5 (tên theo cùng dòng mã slot 10 trên trang; dòng slot 6 chưa tìm thấy mô tả riêng) | 12 × 11.2 × 3.9 |
| `Motedis_S6BBR20_2` | Bracket 20x20 B-type slot 6 (`S6BBR20`) | 20.47 × 20.47 × 18 |
| `Motedis_ALUBR20` | Bracket Alu elox 20x20 (`ALUBR20`) | 20 × 18 × 20 |
| `Motedis_CC3D20x20M4x5` | Corner connector 3D 20x20 B-type slot 6 kèm vít M4x5 | 5 body, 35.3 × 21.2 × 35.3 |
| `Motedis_PTS6B20x20` | Cover cap 20 B-type slot 6 (nắp che đầu thanh, `PTS6B20x20`) | 20 × 20 × 7.5 |
| `Motedis_FNM8` | Flange nut M8 (`FNM8`) | 21 × 8 × 21 |
| `Motedis_Flange_M8` | Trang ghi "Flange nut M6 DIN6923-vz-M6" nhưng tên file là `Flange_M8`; file bên trong (`340me154.STEP`) có hộp bao y hệt `FNM8` | 21 × 8 × 21 (nhiều khả năng trùng `FNM8`, chưa xác nhận) |
| `Motedis_ALUBR20-Drawing`, `Motedis_PTS6B20x20-Drawing` | Bản vẽ PDF của ke ALUBR20 và nắp PTS6B20x20 (`drawing.pdf`) | |

**Chưa đối chiếu với tiêu chuẩn:** hai đai ốc mặt bích chưa so với DIN 6923 (hộp bao 21 mm có vẻ lớn so với M8). Motedis không có bulong/đai ốc lục giác ISO/DIN thường, long đen, hay bulong đầu lục giác chìm; các món đó phải lấy từ nguồn khác.

Chưa làm: thay `SLOT` trong `models/profile2020.py` (số đo rãnh hiện vẫn là ước lượng) bằng mặt cắt thật của thanh này, và chọn kiểu T-nut thay cho `tnut()` trong `models/hardware.py`.
