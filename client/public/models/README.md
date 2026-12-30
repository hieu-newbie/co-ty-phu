# Thư mục Model 3D (`.glb`) — Cờ Tỷ Phú Việt Nam

Game hỗ trợ tự động nạp mô hình 3D thật định dạng **glTF Binary (`.glb`)** bằng `GLTFLoader`.

- **Không cần sửa code:** Chỉ cần chép file `.glb` đúng tên bên dưới vào thư mục này (`client/public/models/`), sau đó tải lại dev server hoặc chạy `npm run build` — game sẽ tự động nhận diện, chuẩn hóa tỷ lệ bằng `Box3`, đặt đáy chạm chính xác mặt đất (`y = 0`), bật bóng đổ (`castShadow` / `receiveShadow`) và `clone()` tái sử dụng tối ưu bộ nhớ.
- **Fallback an toàn:** Bất kỳ file nào chưa chép vào sẽ tự động dùng mô hình dựng sẵn bằng code mà không phát sinh lỗi 404 hay làm gián đoạn ván đấu.

---

## 1. Nhà cấp 1–4 & Khách sạn (40 ô đất)

Lô đất 3D có khuôn viên **`2.94m × 2.68m`** (tâm tại `0, 0`). Hệ thống sẽ tự co giãn đồng đều để không vượt ra vỉa hè hay đâm vào biển báo.

| Tên file `.glb` | Vai trò trong game | Chiều cao mục tiêu (sau chuẩn hóa) | Kích thước mặt bằng tối đa (`W × D`) |
| --- | --- | --- | --- |
| `house_1.glb` | Nhà cấp 1 (biệt thự / nhà phố nhỏ) | `2.85m` | `2.35m × 2.15m` |
| `house_2.glb` | Nhà cấp 2 (nhà phố 3 tầng) | `4.00m` | `2.60m × 2.25m` |
| `house_3.glb` | Nhà cấp 3 (dãy nhà / chung cư mini) | `5.20m` | `2.70m × 2.30m` |
| `house_4.glb` | Nhà cấp 4 (tòa nhà thương mại 5 tầng) | `6.40m` | `2.75m × 2.35m` |
| `hotel.glb` | Khách sạn cấp 5 (tòa tháp nổi bật nhất) | `8.60m` | `2.70m × 2.35m` |

## 2. Cây xanh & Trang trí đường phố

| Tên file `.glb` | Vai trò trong game | Chiều cao mục tiêu | Kích thước tối đa (`W × D`) |
| --- | --- | --- | --- |
| `tree.glb` | Cây xanh vỉa hè & công viên trung tâm | `3.10m` | `2.10m × 2.10m` |
| `lamp.glb` | Cột đèn đường dọc 4 đại lộ | `3.85m` | `1.15m × 1.15m` |

## 3. Quân cờ 3D (6 lựa chọn nhân vật)

Quân cờ chạy trực tiếp trên mặt đường nhựa (`y = 0` cục bộ), hướng mặt trước về trục **`+Z`** để tự động quay đúng hướng khi chạy dọc đại lộ và rẽ góc 90°.

| Tên file `.glb` | Quân cờ tương ứng | Chiều cao mục tiêu | Kích thước tối đa (`W × D`) |
| --- | --- | --- | --- |
| `token_bike.glb` | Xe Máy (`xe-may`) | `0.96m` | `0.95m × 1.15m` |
| `token_boat.glb` | Thuyền Rồng (`thuyen-rong`) | `0.92m` | `0.95m × 1.20m` |
| `token_hat.glb` | Nón Lá (`non-la`) | `0.96m` | `0.95m × 0.95m` |
| `token_crown.glb` | Vương Miện (`vuong-mien`) | `0.85m` | `0.90m × 0.90m` |
| `token_lantern.glb` | Đèn Lồng (`den-long`) | `0.96m` | `0.85m × 0.85m` |
| `token_tophat.glb` | Mũ Tỷ Phú (`mu-ty-phu`) | `0.92m` | `0.92m × 0.92m` |

## 4. Công trình đặc biệt (Tùy chọn mở rộng)

Nếu muốn thay luôn các ô Bến xe / Điện lực / Cấp nước / Trạm thuế bằng model `.glb`:

| Tên file `.glb` | Ô áp dụng | Chiều cao mục tiêu | Kích thước tối đa (`W × D`) |
| --- | --- | --- | --- |
| `station.glb` | 4 Bến xe (`#5, #15, #25, #35`) | `3.20m` | `2.70m × 2.35m` |
| `electric.glb` | Điện Lực (`#12`) | `4.80m` | `2.45m × 2.15m` |
| `water.glb` | Cấp Nước (`#28`) | `4.80m` | `2.40m × 2.15m` |
| `tax.glb` | Trạm Thuế (`#4, #38`) | `3.30m` | `2.55m × 2.15m` |

---

## Khuyến nghị tối ưu hiệu năng WebGL

- **Dung lượng mỗi file:** Nên dưới **`500 KB – 1.5 MB`** (khuyến khích xuất Stylized Low-Poly, nén texture JPEG/WebP bên trong `.glb`, kích thước texture `512×512` hoặc `1024×1024`).
- **Số tam giác (Triangles):**
  - Cây xanh / Đèn đường / Quân cờ: `500 – 3.000` triangles.
  - Nhà cấp 1–4 / Khách sạn: `1.500 – 8.000` triangles.
- **Vật liệu (Materials):** Sử dụng PBR chuẩn (`Principled BSDF` trong Blender -> xuất `.glb` kèm `roughness` / `metalness`). Ánh sáng môi trường `RoomEnvironment` + `ACESFilmicToneMapping` sẽ tự động tạo độ bóng và chiều sâu chân thực.
- **Nguồn tải miễn phí gợi ý:** Kenney Assets (City Kit / Nature Kit), Quaternius, Poly Pizza, Sketchfab (CC0 / CC-BY).
