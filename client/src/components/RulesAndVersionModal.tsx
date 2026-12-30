import { memo, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Bus,
  CheckCircle2,
  Coins,
  Cpu,
  Dices,
  Gavel,
  GitBranch,
  Handshake,
  Info,
  Landmark,
  Lock,
  Radio,
  Scale,
  ShieldCheck,
  Sparkles,
  Table2,
  X,
  Zap,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  GAME_CONFIG,
  formatMoney,
  getUnmortgageCost,
  isBuyableTile,
} from '@shared/boardData';
import type { BoardTile } from '@shared/types';
import { isCsprngAvailable } from '../engine/random';
import {
  APP_CHANGELOG,
  APP_RELEASE_DATE,
  APP_REPO_URL,
  APP_VERSION,
} from '../lib/appVersion';

type ModalTab = 'rules' | 'prices' | 'version';
type PriceFilter = 'all' | 'property' | 'station_utility' | 'special';

interface RulesAndVersionModalProps {
  isOpen: boolean;
  initialTab?: ModalTab;
  onClose: () => void;
}

function getTileBadgeColor(tile: BoardTile): string {
  switch (tile.type) {
    case 'property':
      return COLOR_GROUP_META[tile.colorGroup].hex;
    case 'station':
      return '#64748B';
    case 'utility':
      return tile.utilityKind === 'electric' ? '#F59E0B' : '#06B6D4';
    case 'chance':
      return '#D97706';
    case 'community_chest':
      return '#0284C7';
    case 'tax':
      return '#E11D48';
    case 'go':
      return '#10B981';
    case 'jail':
    case 'go_to_jail':
      return '#EA580C';
    case 'free_parking':
      return '#3B82F6';
  }
}

function getTileCategoryLabel(tile: BoardTile): string {
  switch (tile.type) {
    case 'property':
      return `Nhóm ${COLOR_GROUP_META[tile.colorGroup].name}`;
    case 'station':
      return 'Bến xe liên tỉnh';
    case 'utility':
      return tile.utilityKind === 'electric' ? 'Công ty Điện' : 'Công ty Nước';
    case 'chance':
      return 'Thẻ Cơ Hội';
    case 'community_chest':
      return 'Thẻ Khí Vận';
    case 'tax':
      return 'Ô Thuế';
    case 'go':
      return 'Ô góc — Xuất phát';
    case 'jail':
      return 'Ô góc — Nhà Tù';
    case 'free_parking':
      return 'Ô góc — Đỗ xe';
    case 'go_to_jail':
      return 'Ô góc — Vào Tù';
  }
}

export const RulesAndVersionModal = memo(function RulesAndVersionModal({
  isOpen,
  initialTab = 'rules',
  onClose,
}: RulesAndVersionModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');

  const economySummary = useMemo(() => {
    let totalAssetPrice = 0;
    let propertyCount = 0;
    let stationCount = 0;
    let utilityCount = 0;
    for (const tile of BOARD_TILES) {
      if (isBuyableTile(tile)) {
        totalAssetPrice += tile.price;
        if (tile.type === 'property') propertyCount += 1;
        else if (tile.type === 'station') stationCount += 1;
        else utilityCount += 1;
      }
    }
    return {
      totalAssetPrice,
      buyableCount: propertyCount + stationCount + utilityCount,
      propertyCount,
      stationCount,
      utilityCount,
    };
  }, []);

  const filteredTiles = useMemo(() => {
    switch (priceFilter) {
      case 'property':
        return BOARD_TILES.filter((t) => t.type === 'property');
      case 'station_utility':
        return BOARD_TILES.filter(
          (t) => t.type === 'station' || t.type === 'utility'
        );
      case 'special':
        return BOARD_TILES.filter((t) => !isBuyableTile(t));
      default:
        return BOARD_TILES;
    }
  }, [priceFilter]);

  if (!isOpen) return null;

  const csprngReady = isCsprngAvailable();

  return (
    <div
      data-testid="rules-version-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Luật chơi và thông tin phiên bản Cờ Tỷ Phú Online"
    >
      <div
        className="w-full sm:max-w-3xl rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-white/15 overflow-hidden flex flex-col max-h-[92dvh] animate-sheet-up sm:animate-card-reveal text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-3 pb-3.5 sm:py-4 bg-gradient-to-r from-indigo-950/90 via-slate-900 to-violet-950/80 border-b border-white/10 shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-indigo-400 shrink-0" />
                  <span className="truncate">Luật chơi & Phiên bản</span>
                </h2>
                <span className="font-mono-pin text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/40 shrink-0">
                  {APP_VERSION}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                Cờ Tỷ Phú Việt Nam 40 ô chuẩn quốc tế — Minh bạch kinh tế & công bằng CSPRNG
              </p>
            </div>
            <button
              type="button"
              data-testid="close-rules-modal-btn"
              onClick={onClose}
              aria-label="Đóng hướng dẫn"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 3-Tab Navigation */}
          <div
            className="mt-3 grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/75 border border-white/10"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              data-testid="rules-tab-rules"
              aria-selected={activeTab === 'rules'}
              onClick={() => setActiveTab('rules')}
              className={`min-h-[44px] sm:min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'rules'
                  ? 'bg-indigo-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Luật 40 ô</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="rules-tab-prices"
              aria-selected={activeTab === 'prices'}
              onClick={() => setActiveTab('prices')}
              className={`min-h-[44px] sm:min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'prices'
                  ? 'bg-indigo-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Bảng giá</span>
              <span className="hidden sm:inline truncate">Bảng giá 40 ô</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="rules-tab-version"
              aria-selected={activeTab === 'version'}
              onClick={() => setActiveTab('version')}
              className={`min-h-[44px] sm:min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                activeTab === 'version'
                  ? 'bg-indigo-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Phiên bản</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-scroll custom-scrollbar p-4 sm:p-5 pb-safe space-y-4">
          {/* ============================================================== */}
          {/* TAB 1: LUẬT CHƠI 40 Ô */}
          {/* ============================================================== */}
          {activeTab === 'rules' && (
            <div data-testid="rules-content-rules" className="space-y-3">
              {/* 2 Chế độ luật chơi: Việt Nam vs Quốc Tế */}
              <div
                data-testid="rules-mode-comparison"
                className="rounded-2xl bg-slate-800/75 border border-indigo-400/25 p-3.5 space-y-2"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-teal-300">
                  <Scale className="w-4 h-4 shrink-0" />
                  2 Chế độ Luật chơi (Chọn trước khi bắt đầu)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 p-3 space-y-1">
                    <div className="font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Luật Việt Nam (Dễ chơi — Mặc định)
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Khi dừng ở ô đất trống, người chơi (và AI Bot) có thể chọn{' '}
                      <strong className="text-white">Mua đất</strong> hoặc bấm{' '}
                      <strong className="text-emerald-200">Bỏ qua</strong>. Nếu bỏ qua, ô đất giữ nguyên trạng thái trống (chưa có chủ) và chuyển lượt bình thường, không mở đấu giá.
                    </p>
                  </div>

                  <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 space-y-1">
                    <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
                      <Gavel className="w-3.5 h-3.5 shrink-0" />
                      Luật Quốc Tế (Chuẩn Monopoly)
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Khi dừng ở ô đất trống, nếu không mua (hoặc không đủ tiền), ô đất sẽ bắt buộc đưa ra{' '}
                      <strong className="text-amber-200">Đấu giá công khai</strong> cho toàn bộ người chơi (và AI Bot) trong phòng trả giá.
                    </p>
                  </div>
                </div>
              </div>

              {/* Khởi đầu & Lương */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                    <Coins className="w-4 h-4 shrink-0" />
                    Vốn khởi điểm & Qua Bắt Đầu
                  </div>
                  <ul className="text-xs text-slate-300 space-y-1 leading-relaxed">
                    <li>
                      • Mỗi người khởi đầu với{' '}
                      <strong className="text-emerald-300 font-mono-pin">
                        {formatMoney(GAME_CONFIG.STARTING_MONEY)}
                      </strong>
                      .
                    </li>
                    <li>
                      • Đi qua hoặc dừng tại ô <strong>#0 BẮT ĐẦU</strong> nhận ngay{' '}
                      <strong className="text-emerald-300 font-mono-pin">
                        +{GAME_CONFIG.PASS_GO_BONUS}tr
                      </strong>{' '}
                      tiền lương.
                    </li>
                    <li>
                      • Nếu rút thẻ <em>"Vào Tù ngay lập tức"</em> hoặc dừng ô{' '}
                      <strong>#30 VÀO TÙ</strong> sẽ đi thẳng vào ô #10 và{' '}
                      <strong className="text-rose-300">không nhận +200tr</strong>.
                    </li>
                  </ul>
                </div>

                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-300">
                    <Dices className="w-4 h-4 shrink-0" />
                    Xúc xắc đôi & Luật Ở Tù
                  </div>
                  <ul className="text-xs text-slate-300 space-y-1 leading-relaxed">
                    <li>
                      • Tung được <strong>Đôi</strong> (2 mặt giống nhau) được đi thêm lượt.
                    </li>
                    <li>
                      • Tung đôi <strong>3 lần liên tiếp</strong> trong 1 lượt → vào thẳng Nhà Tù và kết thúc lượt ngay.
                    </li>
                    <li>
                      • <strong>3 cách ra tù:</strong> (1) Tung đôi trong tối đa 3 lượt (lượt 3 không ra đôi sẽ tự trừ{' '}
                      <strong className="text-amber-300 font-mono-pin">50tr</strong> và di chuyển), (2) Nộp phạt{' '}
                      <strong className="text-amber-300 font-mono-pin">50tr</strong>, hoặc (3) Dùng{' '}
                      <strong>Thẻ Ra Tù Miễn Phí</strong>.
                    </li>
                  </ul>
                </div>
              </div>

              {/* Công thức tiền thuê */}
              <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Công thức tính Tiền Thuê chuẩn quốc tế
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-slate-300">
                  <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                      22 Ô Bất Động Sản
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-300">
                      • Đất lẻ: thu theo bảng gốc.<br />
                      • Đủ trọn bộ màu (chưa nhà): <strong className="text-amber-300">×2 tiền thuê</strong>.<br />
                      • Có 1–4 nhà hoặc Khách sạn: thu theo cấp công trình trên Sổ Đỏ.
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Bus className="w-3.5 h-3.5 text-sky-400" />
                      4 Bến Xe Liên Tỉnh
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-300">
                      Tính theo số Bến xe (không thế chấp) chủ đất đang giữ:<br />
                      <strong className="font-mono-pin text-sky-300">
                        1 → 25tr • 2 → 50tr • 3 → 100tr • 4 → 200tr
                      </strong>
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      2 Công Ty Điện / Nước
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-300">
                      Nhân với tổng điểm 2 viên xúc xắc vừa tung:<br />
                      • Sở hữu 1 công ty: <strong className="text-amber-300 font-mono-pin">4× xúc xắc</strong>.<br />
                      • Sở hữu cả 2 công ty: <strong className="text-emerald-300 font-mono-pin">10× xúc xắc</strong>.
                    </p>
                  </div>
                </div>
              </div>

              {/* Xây nhà Chuẩn quốc tế vs Chế độ Nhanh */}
              <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  <Building2 className="w-4 h-4 shrink-0" />
                  Quy tắc Xây Nhà / Khách Sạn (Chuẩn Quốc Tế vs Chế Độ Nhanh)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-3 space-y-1">
                    <div className="font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Chuẩn Quốc Tế (Đang áp dụng)
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Phải sở hữu <strong>trọn bộ màu</strong> (không có ô nào đang thế chấp) mới được xây nhà. Áp dụng{' '}
                      <strong>luật xây đều & bán đều</strong> (chênh lệch số nhà giữa các ô cùng màu tối đa 1 nhà). Đủ 4 nhà mới nâng lên <strong>Khách sạn</strong>. Bán nhà hoàn lại <strong>50%</strong> chi phí.
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 border border-white/10 p-3 space-y-1">
                    <div className="font-extrabold text-slate-200">
                      So sánh với Chế độ Nhanh (Casual)
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Chế độ nhanh thường cho xây tự do khi dừng chân để rút ngắn ván, nhưng dễ gây mất cân bằng lăn cầu tuyết sớm. Bản hiện tại khóa chặt theo <strong>Chuẩn Quốc Tế</strong> kết hợp <strong>Giao dịch P2P</strong> & <strong>Đấu giá</strong> để đề cao chiến thuật gom bộ màu.
                    </p>
                  </div>
                </div>
              </div>

              {/* Thế chấp, Đấu giá, Giao dịch, Phá sản */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                    <Landmark className="w-3.5 h-3.5 shrink-0" />
                    Thế chấp & Chuộc đất
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Thế chấp khi cả nhóm màu không còn nhà để nhận ngay <strong>50%</strong> giá mua (ô thế chấp không thu tiền thuê). Chuộc lại với giá <strong>55%</strong> (50% gốc + 10% lãi).
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-cyan-300">
                    <Gavel className="w-3.5 h-3.5 shrink-0" />
                    Đấu giá & Giao dịch
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Ở <strong>Luật Quốc Tế</strong>, từ chối mua đất sẽ mở <strong>Đấu giá 15s</strong> (reset về 8s mỗi lần có giá mới, bước giá +10tr); ở <strong>Luật Việt Nam</strong> có thể bấm <strong>Bỏ qua</strong> để giữ đất trống. Mọi người chơi tự do trao đổi đất (chưa xây nhà), tiền mặt và thẻ Ra Tù.
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Xử lý Nợ & Phá sản
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Khi số dư âm, chuyển sang <strong>Xử lý Nợ</strong>: bán nhà / thế chấp / giao dịch để trả nợ hoặc <strong>Phá sản</strong> (chuyển toàn bộ tài sản cho chủ nợ, hoặc trả vô chủ nếu nợ Ngân hàng). Người cuối cùng trụ lại chiến thắng!
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: BẢNG GIÁ 40 Ô & CÂN BẰNG KINH TẾ */}
          {/* ============================================================== */}
          {activeTab === 'prices' && (
            <div data-testid="rules-content-prices" className="space-y-3">
              {/* Tổng quan cân bằng kinh tế */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-800/75 border border-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">
                    Ô có thể mua
                  </div>
                  <div className="font-mono-pin text-sm sm:text-base font-black text-white mt-0.5">
                    {economySummary.buyableCount}/40 ô
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {economySummary.propertyCount} đất • {economySummary.stationCount} bến • {economySummary.utilityCount} tiện ích
                  </div>
                </div>
                <div className="rounded-xl bg-slate-800/75 border border-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">
                    Tổng giá trị bàn
                  </div>
                  <div className="font-mono-pin text-sm sm:text-base font-black text-emerald-400 mt-0.5">
                    {formatMoney(economySummary.totalAssetPrice, true)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Chuẩn tỷ lệ Monopoly
                  </div>
                </div>
                <div className="rounded-xl bg-slate-800/75 border border-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">
                    Vốn / Lương vòng
                  </div>
                  <div className="font-mono-pin text-sm sm:text-base font-black text-indigo-300 mt-0.5">
                    1.500 / +200tr
                  </div>
                  <div className="text-[10px] text-slate-400">
                    8 nhóm màu cân bằng
                  </div>
                </div>
              </div>

              {/* Bộ lọc nhanh */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Tất cả (40)' },
                    { id: 'property', label: 'Bất động sản (22)' },
                    { id: 'station_utility', label: 'Bến xe & Tiện ích (6)' },
                    { id: 'special', label: 'Ô đặc biệt (12)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPriceFilter(item.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                      priceFilter === item.id
                        ? 'bg-indigo-500 text-white border-indigo-400'
                        : 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Desktop Table (sm+) */}
              <div className="hidden sm:block rounded-xl border border-white/10 overflow-hidden bg-slate-950/50">
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-800/90 text-slate-300 text-[10.5px] uppercase tracking-wider border-b border-white/10">
                        <th className="py-2 px-2.5 w-10">#</th>
                        <th className="py-2 px-2.5">Địa danh / Ô cờ</th>
                        <th className="py-2 px-2.5 text-right">Giá mua</th>
                        <th className="py-2 px-2.5 text-right">Thuê gốc / ×2</th>
                        <th className="py-2 px-2.5 text-right">Xây nhà</th>
                        <th className="py-2 px-2.5 text-right">Khách sạn</th>
                        <th className="py-2 px-2.5 text-right">Thế chấp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {filteredTiles.map((tile) => {
                        const badgeColor = getTileBadgeColor(tile);
                        return (
                          <tr
                            key={tile.id}
                            className="hover:bg-white/[0.03] transition"
                          >
                            <td className="py-2 px-2.5 font-mono-pin text-slate-400 font-bold">
                              {tile.id}
                            </td>
                            <td className="py-2 px-2.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ backgroundColor: badgeColor }}
                                />
                                <div>
                                  <div className="font-bold text-slate-100">
                                    {tile.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {getTileCategoryLabel(tile)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-pin font-bold text-emerald-300">
                              {isBuyableTile(tile)
                                ? `${tile.price}tr`
                                : tile.type === 'tax'
                                  ? `-${tile.taxAmount}tr`
                                  : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-pin text-slate-200">
                              {tile.type === 'property'
                                ? `${tile.rent[0]}tr / ${tile.rent[0] * 2}tr`
                                : tile.type === 'station'
                                  ? '25–200tr'
                                  : tile.type === 'utility'
                                    ? '4× / 10×'
                                    : tile.type === 'go'
                                      ? '+200tr'
                                      : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-pin text-amber-300">
                              {tile.type === 'property'
                                ? `${tile.houseCost}tr`
                                : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-pin font-bold text-rose-300">
                              {tile.type === 'property'
                                ? `${tile.rent[5]}tr`
                                : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-pin text-slate-400">
                              {isBuyableTile(tile)
                                ? `${tile.mortgageValue}/${getUnmortgageCost(tile)}tr`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Compact Cards (< sm — đảm bảo 0 tràn ngang trên 390x844) */}
              <div className="sm:hidden space-y-2">
                {filteredTiles.map((tile) => {
                  const badgeColor = getTileBadgeColor(tile);
                  return (
                    <div
                      key={tile.id}
                      className="rounded-xl bg-slate-800/65 border border-white/10 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-pin text-[10px] font-bold text-slate-400 w-5 shrink-0">
                            #{tile.id}
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: badgeColor }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">
                              {tile.name}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {getTileCategoryLabel(tile)}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-pin text-xs font-extrabold text-emerald-300 shrink-0">
                          {isBuyableTile(tile)
                            ? `${tile.price}tr`
                            : tile.type === 'tax'
                              ? `-${tile.taxAmount}tr`
                              : tile.type === 'go'
                                ? '+200tr'
                                : 'Sự kiện'}
                        </span>
                      </div>

                      {tile.type === 'property' && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-white/10 text-[10px]">
                          <div>
                            <span className="text-slate-400 block">Thuê / ×2</span>
                            <strong className="font-mono-pin text-slate-200">
                              {tile.rent[0]}tr / {tile.rent[0] * 2}tr
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Xây / K.Sạn</span>
                            <strong className="font-mono-pin text-amber-300">
                              {tile.houseCost}tr / {tile.rent[5]}tr
                            </strong>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-400 block">Cầm / Chuộc</span>
                            <strong className="font-mono-pin text-slate-300">
                              {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                            </strong>
                          </div>
                        </div>
                      )}

                      {tile.type === 'station' && (
                        <div className="pt-1 border-t border-white/10 text-[10px] text-sky-300 flex justify-between">
                          <span>Thuê: 25 / 50 / 100 / 200tr</span>
                          <span className="font-mono-pin text-slate-400">
                            Cầm {tile.mortgageValue}tr
                          </span>
                        </div>
                      )}

                      {tile.type === 'utility' && (
                        <div className="pt-1 border-t border-white/10 text-[10px] text-amber-300 flex justify-between">
                          <span>Thuê: 4× (1 cty) / 10× (2 cty) xúc xắc</span>
                          <span className="font-mono-pin text-slate-400">
                            Cầm {tile.mortgageValue}tr
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: THÔNG TIN PHIÊN BẢN & KIẾN TRÚC */}
          {/* ============================================================== */}
          {activeTab === 'version' && (
            <div data-testid="rules-content-version" className="space-y-3.5">
              {/* Architecture & Fair RNG Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-300">
                    <Radio className="w-4 h-4 shrink-0" />
                    Kiến trúc Realtime & Chống Gian Lận
                  </div>
                  <ul className="text-xs text-slate-300 space-y-1.5 leading-relaxed">
                    <li>
                      • <strong>Chế độ chơi:</strong> {GAME_CONFIG.MIN_PLAYERS}–{GAME_CONFIG.MAX_PLAYERS} người chơi trực tuyến qua <strong>Supabase Realtime (Broadcast &amp; Presence)</strong> với mã PIN 6 ký tự xuyên mọi NAT/4G/Wi-Fi, hoặc chơi kèm <strong>AI Bot</strong>.
                    </li>
                    <li>
                      • <strong>Host-Authoritative:</strong> Máy Chủ phòng giữ toàn quyền xác thực danh tính người chơi (<code>senderKey → playerId</code>), đúng lượt, đủ số dư và quyền sở hữu trước khi phát <code>state_sync</code>.
                    </li>
                    <li>
                      • <strong>Đồng bộ <code>stateVersion</code> &amp; Presence:</strong> Mọi bản cập nhật gắn số phiên bản tăng đơn điệu chống lệch pha; phát hiện rớt mạng tức thì qua Presence để Chủ phòng chuyển Bot AI / bỏ qua lượt.
                    </li>
                  </ul>
                </div>

                <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                      <Cpu className="w-4 h-4 shrink-0" />
                      Bộ Sinh Số Ngẫu Nhiên (Fair RNG)
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                        csprngReady
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                      }`}
                    >
                      {csprngReady ? 'CSPRNG: Bật' : 'Fallback'}
                    </span>
                  </div>
                  <ul className="text-xs text-slate-300 space-y-1.5 leading-relaxed">
                    <li>
                      • Sử dụng <strong>Web Crypto CSPRNG</strong> (<code>crypto.getRandomValues</code>) thay cho <code>Math.random()</code> cho toàn bộ lượt tung xúc xắc và xáo bài Cơ Hội / Khí Vận (Fisher–Yates).
                    </li>
                    <li>
                      • Áp dụng kỹ thuật <strong>Rejection Sampling</strong> để loại bỏ hoàn toàn sai số chia lấy dư (modulo bias), đảm bảo xác suất mỗi mặt 1–6 đồng đều 1/6 (~16.67%).
                    </li>
                    <li>
                      • Đã kiểm chứng tự động bằng bộ kiểm thử <strong>Vitest</strong> (mô phỏng 10.000 lượt tung + các ca luồng biên).
                    </li>
                  </ul>
                </div>
              </div>

              {/* Release & Changelog */}
              <div className="rounded-2xl bg-slate-800/65 border border-white/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    <GitBranch className="w-4 h-4 shrink-0" />
                    Lịch sử Phiên bản (Changelog)
                  </div>
                  <span className="text-[11px] font-mono-pin text-slate-400">
                    Phiên bản hiện tại: <strong className="text-white">{APP_VERSION}</strong> ({APP_RELEASE_DATE})
                  </span>
                </div>

                <div className="space-y-2.5">
                  {APP_CHANGELOG.map((item) => (
                    <div
                      key={item.version}
                      className="rounded-xl bg-slate-900/75 border border-white/10 p-3 space-y-1.5"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono-pin text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-indigo-500/25 text-indigo-200 border border-indigo-400/35">
                          {item.version}
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-white">
                          {item.title}
                        </span>
                      </div>
                      <ul className="text-[11px] sm:text-xs text-slate-300 space-y-1 leading-relaxed">
                        {item.highlights.map((line, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <Sparkles className="w-3 h-3 text-indigo-400 shrink-0 mt-0.5" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                <div className="pt-1 flex items-center justify-between flex-wrap gap-2 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    Mã nguồn mở & chạy 100% phía trình duyệt
                  </span>
                  <a
                    href={APP_REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
                  >
                    GitHub Repository ↗
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-slate-950/60 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 truncate">
            <Handshake className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate">Cờ Tỷ Phú Online {APP_VERSION} • 40 ô Việt Nam</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
});
