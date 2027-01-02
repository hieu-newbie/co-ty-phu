import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Eye,
  Gavel,
  KeyRound,
  PlusCircle,
  Radio,
  Scale,
  Users,
} from 'lucide-react';
import { BOARD_TILES, GAME_CONFIG, PLAYER_TOKENS } from '@shared/boardData';
import type { PlayerTokenId, RuleMode } from '@shared/types';
import { APP_VERSION } from '../lib/appVersion';
import { normalizeRoomPin } from '../lib/realtimeClient';
import { InstallAppButton, IosInstallBanner } from './InstallAppBanner';
import { TokenVectorIcon } from './TokenVectorIcon';

interface HomeScreenProps {
  playerName: string;
  tokenId: PlayerTokenId;
  ruleMode: RuleMode;
  initialRoomCode: string;
  isSubmitting: boolean;
  submitStatusText?: string | null;
  errorMessage: string | null;
  canInstallApp: boolean;
  showIosInstallHint: boolean;
  onInstallApp: () => void;
  onDismissIosHint: () => void;
  onPlayerNameChange: (name: string) => void;
  onTokenChange: (tokenId: PlayerTokenId) => void;
  onRuleModeChange: (ruleMode: RuleMode) => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomCode: string, asSpectator?: boolean) => void;
  onClearError: () => void;
  onOpenRules: () => void;
}

export function HomeScreen({
  playerName,
  tokenId,
  ruleMode,
  initialRoomCode,
  isSubmitting,
  submitStatusText,
  errorMessage,
  canInstallApp,
  showIosInstallHint,
  onInstallApp,
  onDismissIosHint,
  onPlayerNameChange,
  onTokenChange,
  onRuleModeChange,
  onCreateRoom,
  onJoinRoom,
  onClearError,
  onOpenRules,
}: HomeScreenProps) {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [roomCode, setRoomCode] = useState(initialRoomCode);

  const selectedToken =
    PLAYER_TOKENS.find((t) => t.id === tokenId) ?? PLAYER_TOKENS[0];

  const handleRoomCodeChange = (value: string) => {
    const cleaned = normalizeRoomPin(value);
    setRoomCode(cleaned);
    if (errorMessage) onClearError();
  };

  // Tách mã lỗi kỹ thuật [ERR_...] để hiển thị dạng badge dễ chẩn đoán
  const errorDiagMatch = errorMessage?.match(/\[(ERR_[A-Z0-9_:-]+)\]\.?$/);
  const errorDiagCode = errorDiagMatch ? errorDiagMatch[1] : null;
  const errorDisplayText =
    errorMessage && errorDiagMatch
      ? errorMessage.replace(/\s*\[ERR_[A-Z0-9_:-]+\]\.?$/, '').trim()
      : errorMessage;

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    onJoinRoom(roomCode);
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    onCreateRoom();
  };

  return (
    <div className="min-h-dvh pt-safe pb-safe px-4 py-6 sm:px-6 sm:py-10 flex flex-col items-center justify-center overflow-x-hidden">
      <div className="w-full max-w-4xl">
        {/* Top Hero Header */}
        <header className="text-center mb-5 sm:mb-8">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/75 border border-white/10 text-slate-300 text-xs sm:text-sm font-medium mb-3.5 shadow-lg backdrop-blur-md">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            <span>Supabase Realtime Sẵn Sàng</span>
            <span className="text-slate-600">•</span>
            <span>{BOARD_TILES.length} ô Việt Nam</span>
            <span className="text-slate-600">•</span>
            <span>
              {GAME_CONFIG.MIN_PLAYERS}–{GAME_CONFIG.MAX_PLAYERS} người / AI Bot
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white drop-shadow-sm">
            CỜ TỶ PHÚ{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400 bg-clip-text text-transparent">
              VIỆT NAM
            </span>
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-slate-400 max-w-xl mx-auto">
            Chinh phục 40 địa danh dọc miền đất nước cùng bạn bè hoặc AI Bot theo thời gian thực.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              data-testid="open-rules-btn"
              onClick={onOpenRules}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-slate-900/80 hover:bg-slate-800 text-indigo-200 border border-indigo-400/35 shadow-lg backdrop-blur-md transition cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Luật chơi & Phiên bản</span>
              <span className="font-mono-pin text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-500/25 text-indigo-200">
                {APP_VERSION}
              </span>
            </button>

            {canInstallApp && (
              <InstallAppButton canInstall={canInstallApp} onInstall={onInstallApp} />
            )}
          </div>
        </header>

        {showIosInstallHint && (
          <div className="mb-4">
            <IosInstallBanner
              visible={showIosInstallHint}
              onDismiss={onDismissIosHint}
            />
          </div>
        )}

        {/* Main Glass Card */}
        <div className="bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Column: Player Identity & Token Picker */}
            <section className="lg:col-span-7 p-5 sm:p-7 border-b lg:border-b-0 lg:border-r border-white/10">
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-lg border border-white/20"
                    style={{
                      backgroundColor: selectedToken.color,
                      boxShadow: `0 0 18px ${selectedToken.color}66`,
                    }}
                  >
                    <TokenVectorIcon tokenId={selectedToken.id} className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-white">
                      Hồ sơ người chơi
                    </h2>
                    <p className="text-xs text-slate-400">
                      Chọn tên hiển thị và quân cờ đại diện
                    </p>
                  </div>
                </div>
                <span
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border"
                  style={{
                    backgroundColor: `${selectedToken.color}22`,
                    borderColor: `${selectedToken.color}55`,
                    color: '#f8fafc',
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: selectedToken.color }}
                  />
                  {selectedToken.name}
                </span>
              </div>

              {/* Player Name Input */}
              <div className="mb-5">
                <label
                  htmlFor="player-name-input"
                  className="block text-sm font-semibold text-slate-300 mb-1.5"
                >
                  Tên hiển thị
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => {
                    onPlayerNameChange(e.target.value);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="Nhập tên của bạn (2–20 ký tự)..."
                  className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-4 py-3 text-base font-medium text-white placeholder:text-slate-500 focus:border-indigo-400 focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition"
                />
              </div>

              {/* 6 Token & Color Choices */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-slate-300">
                    Màu & Biểu tượng quân cờ
                  </span>
                  <span className="text-xs text-slate-500">6 lựa chọn</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PLAYER_TOKENS.map((option) => {
                    const isSelected = option.id === tokenId;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onTokenChange(option.id)}
                        className={`relative flex items-center gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                          isSelected
                            ? 'shadow-lg scale-[1.01]'
                            : 'border-white/10 bg-slate-800/60 hover:border-white/25 hover:bg-slate-800/90'
                        }`}
                        style={
                          isSelected
                            ? {
                                borderColor: option.color,
                                backgroundColor: `${option.color}22`,
                                boxShadow: `0 0 18px ${option.color}33`,
                              }
                            : undefined
                        }
                      >
                        <div
                          className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-white shadow-sm border border-white/20"
                          style={{ backgroundColor: option.color }}
                        >
                          <TokenVectorIcon tokenId={option.id} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {option.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-400">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: option.color }}
                            />
                            <span className="truncate">{option.colorName}</span>
                          </div>
                        </div>

                        {isSelected && (
                          <span
                            className="absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center text-white shadow-sm"
                            style={{ backgroundColor: option.color }}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Right Column: Create or Join Room */}
            <section className="lg:col-span-5 p-5 sm:p-7 bg-slate-950/40 flex flex-col justify-between">
              <div>
                {/* Segmented Switch */}
                <div
                  className="grid grid-cols-2 p-1 rounded-xl bg-slate-950/80 border border-white/10 mb-5"
                  role="tablist"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'create'}
                    onClick={() => {
                      setActiveTab('create');
                      if (errorMessage) onClearError();
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-sm font-bold transition cursor-pointer ${
                      activeTab === 'create'
                        ? 'bg-indigo-500 text-white shadow-md'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <PlusCircle className="w-4 h-4" />
                    Tạo phòng
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'join'}
                    onClick={() => {
                      setActiveTab('join');
                      if (errorMessage) onClearError();
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-sm font-bold transition cursor-pointer ${
                      activeTab === 'join'
                        ? 'bg-indigo-500 text-white shadow-md'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                    Vào phòng
                  </button>
                </div>

                {/* Error Alert với mã lỗi chẩn đoán chi tiết */}
                {errorMessage && (
                  <div
                    role="alert"
                    data-testid="home-error-alert"
                    className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-400/45 bg-rose-500/15 px-3.5 py-3 text-sm text-rose-100"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <div className="space-y-1 min-w-0">
                      <p className="font-medium leading-snug break-words">
                        {errorDisplayText}
                      </p>
                      {errorDiagCode && (
                        <span
                          data-testid="error-diagnostic-code"
                          className="inline-block font-mono-pin text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-950/80 border border-rose-400/40 text-rose-300"
                        >
                          Mã chẩn đoán: {errorDiagCode}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'create' ? (
                  <form onSubmit={handleCreateSubmit} className="space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-200">
                          <Scale className="w-4 h-4 text-emerald-400" />
                          Chọn chế độ luật chơi
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Đổi được ở phòng chờ
                        </span>
                      </div>

                      <div
                        className="grid grid-cols-1 gap-2"
                        role="radiogroup"
                        aria-label="Chế độ luật chơi"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={ruleMode === 'VN'}
                          data-testid="rule-mode-vn"
                          onClick={() => onRuleModeChange('VN')}
                          className={`relative w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                            ruleMode === 'VN'
                              ? 'bg-emerald-500/15 border-emerald-400/70 shadow-lg shadow-emerald-950/35'
                              : 'bg-slate-900/60 border-white/10 hover:border-white/25 hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-extrabold text-white">
                                  Luật Việt Nam (Dễ chơi)
                                </span>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-500/25 text-emerald-300 border border-emerald-400/35">
                                  Mặc định
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 leading-relaxed">
                                Vào ô đất trống có thể chọn Mua hoặc Bỏ qua (đất giữ nguyên trạng thái trống).
                              </p>
                            </div>
                            <span
                              className={`shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center border transition ${
                                ruleMode === 'VN'
                                  ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                                  : 'border-white/25 bg-slate-950/60'
                              }`}
                            >
                              {ruleMode === 'VN' && (
                                <Check className="w-3 h-3 stroke-[3]" />
                              )}
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={ruleMode === 'INTL'}
                          data-testid="rule-mode-intl"
                          onClick={() => onRuleModeChange('INTL')}
                          className={`relative w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                            ruleMode === 'INTL'
                              ? 'bg-amber-500/15 border-amber-400/70 shadow-lg shadow-amber-950/35'
                              : 'bg-slate-900/60 border-white/10 hover:border-white/25 hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Gavel className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span className="text-sm font-extrabold text-white">
                                  Luật Quốc Tế (Chuẩn)
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 leading-relaxed">
                                Vào ô đất trống nếu không mua sẽ bắt buộc đưa ra Đấu giá công khai.
                              </p>
                            </div>
                            <span
                              className={`shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center border transition ${
                                ruleMode === 'INTL'
                                  ? 'bg-amber-400 border-amber-200 text-slate-950'
                                  : 'border-white/25 bg-slate-950/60'
                              }`}
                            >
                              {ruleMode === 'INTL' && (
                                <Check className="w-3 h-3 stroke-[3]" />
                              )}
                            </span>
                          </div>
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full min-h-[48px] py-3.5 px-5 rounded-xl font-extrabold text-base text-white bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 hover:from-indigo-400 hover:via-violet-400 hover:to-fuchsia-400 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-950/60 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <PlusCircle className="w-5 h-5" />
                      {isSubmitting
                        ? (submitStatusText ?? 'Đang khởi tạo phòng Realtime...')
                        : 'Tạo phòng ngay'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleJoinSubmit} className="space-y-4">
                    {initialRoomCode.length === 6 &&
                      roomCode === initialRoomCode && (
                        <div
                          data-testid="invite-link-prefill-badge"
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-3 py-2 text-xs font-bold text-emerald-200"
                        >
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>
                            Đã tự điền mã phòng{' '}
                            <strong className="font-mono-pin text-white">
                              {initialRoomCode}
                            </strong>{' '}
                            từ link mời!
                          </span>
                        </div>
                      )}
                    <div>
                      <label
                        htmlFor="room-pin-input"
                        className="block text-sm font-semibold text-slate-300 mb-1.5"
                      >
                        Nhập mã PIN 6 ký tự
                      </label>
                      <input
                        id="room-pin-input"
                        type="text"
                        inputMode="text"
                        autoComplete="off"
                        maxLength={64}
                        value={roomCode}
                        onChange={(e) => handleRoomCodeChange(e.target.value)}
                        placeholder="VD: VN2026"
                        className="w-full font-mono-pin tracking-[0.35em] text-center uppercase text-2xl font-extrabold rounded-xl border-2 border-white/15 bg-slate-950/80 px-4 py-3.5 text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition"
                      />
                      <p className="mt-1.5 text-xs text-slate-400 text-center">
                        Nếu ván đấu đã bắt đầu, nhập mã PIN sẽ tự vào ở chế độ Khán giả
                      </p>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="submit"
                        data-testid="join-room-btn"
                        disabled={isSubmitting || roomCode.length < 6}
                        className="w-full min-h-[48px] py-3.5 px-5 rounded-xl font-extrabold text-base text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed shadow-lg shadow-emerald-950/50 transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Users className="w-5 h-5" />
                        {isSubmitting
                          ? (submitStatusText ?? 'Đang kết nối tới chủ phòng...')
                          : 'Tham gia phòng'}
                      </button>

                      <button
                        type="button"
                        data-testid="spectate-room-btn"
                        disabled={isSubmitting || roomCode.length < 6}
                        onClick={() => onJoinRoom(roomCode, true)}
                        className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-sm text-sky-200 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span>Vào xem (Khán giả)</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                <span>Vốn khởi điểm: 1.500 triệu</span>
                <span>Qua BẮT ĐẦU: +200 triệu</span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
