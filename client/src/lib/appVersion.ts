// ============================================================================
// Thông tin phiên bản, Changelog và Kiến trúc kỹ thuật — Cờ Tỷ Phú Online
// ============================================================================

export const APP_VERSION = 'v1.1.0';
export const APP_RELEASE_DATE = '2026-12-20';
export const APP_REPO_URL = 'https://github.com/hieu-newbie/co-ty-phu';

export interface ChangelogItem {
  version: string;
  title: string;
  highlights: string[];
}

export const APP_CHANGELOG: ChangelogItem[] = [
  {
    version: 'v1.1.0',
    title: 'Nâng cấp Supabase Realtime (Broadcast & Presence) & Bàn cờ thương mại',
    highlights: [
      'Bổ sung 2 chế độ luật chơi: Luật Việt Nam (cho phép Bỏ qua giữ đất trống, mặc định) và Luật Quốc Tế (bắt buộc Đấu giá công khai), đồng bộ qua Supabase Realtime và áp dụng cho cả AI Bot.',
      'Thay thế hoàn toàn WebRTC PeerJS bằng Supabase Realtime Channel (`room:<PIN>`) qua WebSocket ổn định xuyên mọi NAT/4G/Wi-Fi cho 2–6 thiết bị.',
      'Theo dõi trực tuyến thời gian thực qua Presence và cho phép Chủ phòng chuyển thành Bot AI hoặc bỏ qua lượt nếu có người mất kết nối giữa ván.',
      'Bàn cờ tỷ lệ chuẩn 1.45fr với 40 ô thẻ sáng tương phản cao, xúc xắc 3D, nút bấm nổi khối và cột phải 2 tab Chat | Nhật ký.',
    ],
  },
  {
    version: 'v1.0.0',
    title: 'Bản phát hành hoàn chỉnh — CSPRNG, Luật chơi 40 ô & Test Luồng biên',
    highlights: [
      'Chuẩn hóa bộ sinh số ngẫu nhiên công bằng CSPRNG (crypto.getRandomValues + rejection sampling) cho xúc xắc và xáo bài Cơ Hội / Khí Vận.',
      'Bổ sung xác thực danh tính phía Chủ phòng (Host-authoritative), tăng đơn điệu stateVersion chống lệch/giả mạo trạng thái và bộ kiểm thử tự động Vitest cho các ca luồng biên.',
      'Thêm Modal Luật chơi 40 ô, Bảng giá minh bạch 40 địa danh và Metadata SEO/OpenGraph đầy đủ.',
    ],
  },
  {
    version: 'v0.8.0',
    title: 'Đầy đủ luật Cờ Tỷ Phú 40 ô Việt Nam & AI Bot thông minh',
    highlights: [
      'Xây nhà/Khách sạn theo luật xây đều, Thế chấp 50% / Chuộc 55%, Đấu giá trực tiếp có đồng hồ đếm ngược, Giao dịch tài sản và xử lý Nợ / Phá sản.',
      'Tích hợp AI Bot tùy chọn ngay tại phòng chờ (1–5 Bot) với âm thanh Web Audio API thuần và hỗ trợ cài đặt PWA.',
    ],
  },
];
