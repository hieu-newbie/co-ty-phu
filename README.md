# Cờ Tỷ Phú Việt Nam Online (40 Ô Chuẩn Quốc Tế)

Trò chơi **Cờ Tỷ Phú Multiplayer thời gian thực** (2–6 người chơi) lấy cảm hứng từ 40 địa danh Việt Nam dọc miền đất nước, tối ưu giao diện cho cả máy tính (Desktop) và điện thoại (Mobile-first).

---

## Tính năng nổi bật

- **Phòng chơi Multiplayer (2–6 người):** Tạo phòng sinh mã PIN 6 ký tự, copy mã/link mời, chọn 6 màu & quân cờ riêng, chat nhanh trong phòng chờ, và **tự động kết nối lại (Reconnect)** khi F5 hoặc rớt mạng.
- **Bàn cờ 40 ô Việt Nam chuẩn quốc tế:**
  - 4 ô góc (`BẮT ĐẦU`, `NHÀ TÙ / THĂM TÙ`, `ĐỖ XE MIỄN PHÍ`, `VÀO TÙ`),
  - 22 bất động sản chia 8 nhóm màu (từ *Phố Cổ Hội An* đến *Hồ Hoàn Kiếm*),
  - 4 Bến xe liên tỉnh, 2 Công ty Điện Lực / Cấp Nước, 3 ô Cơ Hội (16 thẻ), 3 ô Khí Vận (16 thẻ), 2 ô Thuế.
- **Luật chơi đầy đủ (Server-authoritative):**
  - Tung 2 xúc xắc, đi qua Bắt Đầu `+200 triệu`, tung đôi đi thêm lượt, tung đôi 3 lần vào tù, 3 cách ra tù.
  - Tính tiền thuê tự động (×2 khi đủ bộ màu, bậc thuê 1–4 Bến xe, 4×/10× Điện–Nước).
  - **Xây nhà / Khách sạn & Bán lại** theo đúng quy tắc xây đều / bán đều (hiển thị nhà xanh & khách sạn đỏ ngay trên bàn cờ).
  - **Thế chấp (50%) & Chuộc đất (55%)** kèm nhãn `ĐÃ THẾ CHẤP` miễn tiền thuê.
  - **Đấu giá thời gian thực** với đồng hồ đếm ngược 15 giây (reset 8 giây mỗi lần trả giá cao hơn) cho toàn phòng khi từ chối mua đất.
  - **Giao dịch / Trao đổi tài sản** giữa 2 người chơi (sổ đỏ chưa xây nhà, tiền mặt, Thẻ Ra Tù).
  - **Xử lý Nợ (`DEBT_RESOLUTION`), Phá sản & Tổng kết Chiến thắng** tính tổng tài sản ròng.
- **Mobile-first UX & Âm thanh Web Audio:**
  - Thanh điều hướng đáy **Bottom Navigation 4 khu vực** trên điện thoại (*Bàn cờ*, *Tài sản*, *Giao dịch*, *Nhật ký & Chat* có chấm đỏ báo tin nhắn mới), nút bấm đạt chuẩn cảm ứng `>= 44px`.
  - Bộ tổng hợp âm thanh **Web Audio API thuần** (không cần file `.mp3`) cho lắc xúc xắc, tiếng bước nhảy quân cờ, ting tiền, rút thẻ, vào tù và chiến thắng — kèm nút Bật/Tắt âm thanh.

---

## Cấu trúc thư mục

```text
.
├── shared/
│   ├── types.ts        # Kiểu dữ liệu dùng chung & hợp đồng sự kiện Socket.IO
│   └── boardData.ts    # Dữ liệu 40 ô Việt Nam, 32 thẻ bài, công thức tài sản
├── server/
│   ├── src/
│   │   ├── index.ts        # Express + Socket.IO server (PORT, CLIENT_URL)
│   │   ├── roomManager.ts  # Quản lý phòng (Map<string, GameRoom>), reconnect
│   │   └── gameEngine.ts   # Máy trạng thái trò chơi (luật chơi Đợt 2 & 3)
│   └── .env.example
├── client/
│   ├── src/
│   │   ├── components/     # Home, Lobby, GameBoard, Modals (Sổ Đỏ, Đấu giá, Giao dịch...)
│   │   └── lib/            # socket.ts, storage.ts, sound.ts (Web Audio)
│   └── .env.example
└── package.json            # npm workspaces + concurrently
```

---

## 1. Cài đặt và chạy trên máy tính (Local)

**Yêu cầu:** Node.js `>= 20` và npm.

```bash
# 1. Cài đặt toàn bộ gói phụ thuộc (root, server, client)
npm install

# 2. Chạy đồng thời cả Backend (cổng 3001) và Frontend (cổng 5173)
npm run dev
```

Sau khi chạy xong:
- Giao diện trò chơi: **http://localhost:5173**
- Máy chủ API / Healthcheck: **http://localhost:3001/api/health**
- Trên cùng mạng Wi-Fi, bạn bè dùng điện thoại có thể mở trực tiếp địa chỉ `Network` mà Vite hiển thị (ví dụ `http://192.168.x.x:5173`).

Các lệnh kiểm tra khác:
```bash
npm run typecheck   # Kiểm tra lỗi TypeScript toàn dự án
npm run build       # Biên dịch bản production cho cả server và client
```

---

## 2. Mở link tạm chơi ngay với bạn bè (Cloudflare Tunnel / ngrok)

Vì Vite đã cấu hình proxy sẵn `/socket.io` và `/api` sang Backend cổng `3001` (và bật `allowedHosts: true`), bạn **chỉ cần mở duy nhất 1 tunnel trỏ vào cổng `5173`** khi đang chạy `npm run dev`!

### Cách A: Dùng Cloudflare Tunnel (miễn phí, không cần tài khoản)
1. Cài `cloudflared` (trên Windows có thể chạy `winget install Cloudflare.cloudflared`).
2. Giữ cửa sổ `npm run dev` đang chạy, mở terminal thứ 2 và gõ:
   ```bash
   cloudflared tunnel --url http://localhost:5173
   ```
3. Sao chép đường link dạng `https://xxxx-xxxx.trycloudflare.com` hiện trên màn hình và gửi cho bạn bè để vào chơi ngay trên điện thoại hoặc máy tính!

### Cách B: Dùng ngrok
1. Cài [ngrok](https://ngrok.com/) và đăng nhập token (`ngrok config add-authtoken <TOKEN>`).
2. Khi `npm run dev` đang chạy, mở terminal thứ 2 và gõ:
   ```bash
   ngrok http 5173
   ```
3. Gửi đường link `https://xxxx.ngrok-free.app` cho bạn bè.

---

## 3. Hướng dẫn Deploy 100% Client-only lên Vercel (Không cần Backend!)

Ứng dụng đã được nâng cấp kiến trúc **Client-only PeerJS (WebRTC P2P)**: toàn bộ Game Engine 40 ô, Bot AI và quản lý phòng chạy trực tiếp trên trình duyệt của Chủ phòng (Peer ID `cotyphu-<6-ký-tự-PIN>`), người chơi khác nhập mã PIN để kết nối trực tiếp P2P — **không cần deploy server Node.js trên Render**.

### Deploy trực tiếp lên Vercel (Miễn phí)
1. Đưa mã nguồn lên GitHub (hoặc kết nối repo `co-ty-phu`).
2. Vào [Vercel Dashboard](https://vercel.com/) → **Add New...** → **Project** → Import repository.
3. Cấu hình một trong hai cách sau đều chạy mượt:
   - **Cách 1 (Khuyên dùng — Root Directory để trống):**
     - **Install Command:** `npm install`
     - **Build Command:** `npm run build -w client`
     - **Output Directory:** `client/dist`
   - **Cách 2 (Chỉ deploy thư mục `client/`):**
     - **Root Directory:** `client`
     - **Framework Preset:** `Vite`
     - **Build Command:** `npm run build`
     - **Output Directory:** `dist`
     - *(Đảm bảo tùy chọn mặc định "Include source files outside of the Root Directory in the Build Step" đang bật để Vite đọc được `../shared`.)*
4. Không cần thêm biến môi trường nào — nhấn **Deploy** và chơi ngay!
