// ============================================================================
// Thông tin phiên bản, Changelog và Kiến trúc kỹ thuật — Cờ Tỷ Phú Online
// ============================================================================

export const APP_VERSION = 'v1.0.0';
export const APP_RELEASE_DATE = '2026-12-18';
export const APP_REPO_URL = 'https://github.com/hieu-newbie/co-ty-phu';

export interface ChangelogItem {
  version: string;
  title: string;
  highlights: string[];
}

export const APP_CHANGELOG: ChangelogItem[] = [
  {
    version: 'v1.0.0',
    title: 'Bản phát hành hoàn chỉnh — Modern Dark UI, CSPRNG & Test Luồng biên',
    highlights: [
      'Giao diện Modern Dark Glassmorphism đồng bộ 100%, 40 ô vector SVG sắc nét, trung tâm 3 tầng Flexbox không đè chữ và HUD chấm màu nhóm đất.',
      'Chuẩn hóa bộ sinh số ngẫu nhiên công bằng CSPRNG (crypto.getRandomValues + rejection sampling) cho xúc xắc và xáo bài Cơ Hội / Khí Vận.',
      'Bổ sung xác thực danh tính Peer phía Chủ phòng (Host-authoritative), tăng đơn điệu stateVersion chống lệch/giả mạo trạng thái và bộ kiểm thử tự động Vitest cho các ca luồng biên.',
      'Thêm Modal Luật chơi 40 ô, Bảng giá minh bạch 40 địa danh và Metadata SEO/OpenGraph đầy đủ.',
    ],
  },
  {
    version: 'v0.9.0',
    title: 'Kiến trúc Client-Only PeerJS (WebRTC P2P) & GitHub Pages',
    highlights: [
      'Đưa toàn bộ Game Engine & AI Bot chạy trực tiếp trên trình duyệt Chủ phòng, kết nối P2P bằng mã PIN 6 ký tự không cần máy chủ backend riêng.',
      'Hỗ trợ PWA cài đặt lên màn hình chính (manifest, Service Worker, Safe Area) và tự động khôi phục phiên khi F5.',
    ],
  },
  {
    version: 'v0.8.0',
    title: 'Đầy đủ luật Cờ Tỷ Phú 40 ô Việt Nam & AI Bot thông minh',
    highlights: [
      'Xây nhà/Khách sạn theo luật xây đều, Thế chấp 50% / Chuộc 55%, Đấu giá trực tiếp có đồng hồ đếm ngược, Giao dịch tài sản P2P và xử lý Nợ / Phá sản.',
      'Tích hợp AI Bot tùy chọn ngay tại phòng chờ (1–5 Bot) với âm thanh Web Audio API thuần.',
    ],
  },
];
