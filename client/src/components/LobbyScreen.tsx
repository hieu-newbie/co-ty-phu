import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  Clock,
  Coins,
  Copy,
  Crown,
  Eye,
  Gavel,
  Link2,
  LogOut,
  Play,
  Plus,
  QrCode,
  Scale,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { GAME_CONFIG, PLAYER_TOKENS, getTokenOption } from '@shared/boardData';
import type {
  GameMode,
  GameRoom,
  PlayerTokenId,
  RuleMode,
  StartingMoneyOption,
  TurnTimeLimitSec,
} from '@shared/types';
import { InstallAppButton, IosInstallBanner } from './InstallAppBanner';
import { InviteQrModal } from './InviteQrModal';
import { LobbyChat } from './LobbyChat';
import { TokenVectorIcon } from './TokenVectorIcon';

interface LobbyScreenProps {
  room: GameRoom;
  currentPlayerId: string;
  isSpectator?: boolean;
  isConnected: boolean;
  isStarting: boolean;
  errorMessage: string | null;
  canInstallApp: boolean;
  showIosInstallHint: boolean;
  onInstallApp: () => void;
  onDismissIosHint: () => void;
  onSelectToken: (tokenId: PlayerTokenId) => void;
  onSelectRuleMode: (ruleMode: RuleMode) => void;
  onUpdateRoomSettings: (settings: {
    turnTimeLimitSec?: TurnTimeLimitSec;
    gameMode?: GameMode;
    startingMoney?: StartingMoneyOption;
  }) => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onSendChat: (text: string) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function LobbyScreen({
  room,
  currentPlayerId,
  isSpectator = false,
  isConnected,
  isStarting,
  errorMessage,
  canInstallApp,
  showIosInstallHint,
  onInstallApp,
  onDismissIosHint,
  onSelectToken,
  onSelectRuleMode,
  onUpdateRoomSettings,
  onAddBot,
  onRemoveBot,
  onSendChat,
  onStartGame,
  onLeaveRoom,
  onOpenRules,
}: LobbyScreenProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
  const currentTurnLimit: TurnTimeLimitSec =
    room.turnTimeLimitSec === 0 ||
    room.turnTimeLimitSec === 30 ||
    room.turnTimeLimitSec === 45
      ? room.turnTimeLimitSec
      : GAME_CONFIG.DEFAULT_TURN_TIME_LIMIT_SEC;
  const currentGameMode: GameMode = room.gameMode === 'fast' ? 'fast' : 'classic';
  const currentStartingMoney: StartingMoneyOption =
    room.startingMoney === 1000 ||
    room.startingMoney === 1500 ||
    room.startingMoney === 2000
      ? room.startingMoney
      : GAME_CONFIG.STARTING_MONEY;
  const spectatorCount = room.spectators?.length ?? 0;

  const me = room.players.find((p) => p.id === currentPlayerId);
  const host = room.players.find((p) => p.isHost);
  const connectedCount = room.players.filter((p) => p.isConnected).length;
  const canStart =
    Boolean(me?.isHost) &&
    isConnected &&
    room.players.length >= room.minPlayers &&
    connectedCount >= room.minPlayers;

  const emptySlotsCount = Math.max(0, room.maxPlayers - room.players.length);

  const handleCopyCode = async () => {
    const ok = await copyText(room.code);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyInviteLink = async () => {
    const ok = await copyText(inviteUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="min-h-dvh pt-safe pb-safe px-3 py-4 sm:px-6 sm:py-6 overflow-x-hidden">
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5">
        {showIosInstallHint && (
          <IosInstallBanner
            visible={showIosInstallHint}
            onDismiss={onDismissIosHint}
          />
        )}

        {/* Top Room Header Bar */}
        <header className="bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  <span>Phòng chờ Cờ Tỷ Phú</span>
                  <span className="text-slate-600">•</span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      isConnected ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {isConnected ? (
                      <>
                        <Wifi className="w-3.5 h-3.5" />
                        Trực tuyến
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5 animate-pulse" />
                        Đang kết nối lại...
                      </>
                    )}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <span className="text-xs sm:text-sm font-semibold text-slate-400">
                    MÃ PHÒNG:
                  </span>
                  <span
                    data-testid="room-code-display"
                    className="font-mono-pin text-2xl sm:text-3xl font-extrabold tracking-[0.2em] text-indigo-200 bg-indigo-500/20 border border-indigo-400/40 px-3.5 py-1 rounded-xl"
                  >
                    {room.code}
                  </span>
                  {isSpectator && (
                    <span
                      data-testid="spectator-mode-badge"
                      className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-xl bg-sky-500/20 text-sky-200 border border-sky-400/45"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Đang xem (Khán giả)</span>
                    </span>
                  )}
                  {spectatorCount > 0 && !isSpectator && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xl bg-sky-500/15 text-sky-300 border border-sky-400/30">
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>{spectatorCount} khán giả</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="open-rules-btn"
                onClick={onOpenRules}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/35 transition cursor-pointer"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Luật chơi & Phiên bản</span>
              </button>

              <InstallAppButton
                canInstall={canInstallApp}
                onInstall={onInstallApp}
              />

              <button
                type="button"
                onClick={handleCopyCode}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white shadow-md transition cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-4 h-4" />
                    Đã sao chép!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy mã phòng
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="copy-invite-link-btn"
                onClick={handleCopyInviteLink}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15 transition cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    Đã copy link!
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" />
                    Copy Link mời
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="show-qr-btn"
                onClick={() => setShowQrModal(true)}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/35 transition cursor-pointer"
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>Hiện mã QR</span>
              </button>

              <button
                type="button"
                onClick={onLeaveRoom}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-400/30 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Rời phòng</span>
              </button>
            </div>
          </div>
        </header>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-2xl border border-rose-400/40 bg-rose-950/80 backdrop-blur-md px-4 py-3 text-sm text-rose-200 shadow-lg"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span className="font-medium">{errorMessage}</span>
          </div>
        )}

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Left: Players & Token Switcher & Start Button */}
          <div className="lg:col-span-7 space-y-4">
            {/* Players List Card */}
            <section className="bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-white">
                      Người chơi trong phòng
                    </h2>
                    <p className="text-xs text-slate-400">
                      {connectedCount}/{room.players.length} sẵn sàng • Tối đa{' '}
                      {room.maxPlayers} người
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {me?.isHost && emptySlotsCount > 0 && (
                    <button
                      type="button"
                      data-testid="add-bot-header-btn"
                      disabled={!isConnected}
                      onClick={onAddBot}
                      className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white shadow-md disabled:opacity-45 transition cursor-pointer"
                    >
                      <Bot className="w-4 h-4" />
                      <span>+ Thêm Bot</span>
                    </button>
                  )}
                  <span className="text-sm font-mono-pin font-extrabold text-emerald-300 bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 rounded-full">
                    {room.players.length}/{room.maxPlayers}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {room.players.map((player) => {
                  const token = getTokenOption(player.tokenId);
                  const isMe = player.id === currentPlayerId;
                  return (
                    <div
                      key={player.id}
                      data-testid={player.isBot ? 'bot-player-card' : 'player-card'}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition ${
                        isMe
                          ? 'bg-indigo-500/15 border-indigo-400/50 shadow-md'
                          : player.isBot
                            ? 'bg-violet-500/10 border-violet-400/25'
                            : 'bg-slate-800/60 border-white/10'
                      } ${!player.isConnected ? 'opacity-55' : ''}`}
                    >
                      <div
                        className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-white shadow-md border border-white/25"
                        style={{ backgroundColor: token.color }}
                      >
                        <TokenVectorIcon tokenId={player.tokenId} className="w-5 h-5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white truncate">
                            {player.name}
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-500 text-white shrink-0">
                              Bạn
                            </span>
                          )}
                          {player.isBot && (
                            <span
                              data-testid="bot-badge"
                              className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-violet-600 text-white shrink-0"
                            >
                              <Bot className="w-3 h-3" />
                              BOT
                            </span>
                          )}
                          {player.isHost && (
                            <span
                              title="Chủ phòng"
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-400/35 shrink-0"
                            >
                              <Crown className="w-3 h-3" />
                              Chủ phòng
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-300">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: token.color }}
                            />
                            {token.name}
                          </span>
                          <span className="text-slate-600">•</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              player.isBot
                                ? 'text-violet-300'
                                : player.isConnected
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                player.isBot
                                  ? 'bg-violet-400'
                                  : player.isConnected
                                    ? 'bg-emerald-400'
                                    : 'bg-amber-400 animate-pulse'
                              }`}
                            />
                            {player.isBot
                              ? 'Sẵn sàng'
                              : player.isConnected
                                ? 'Trực tuyến'
                                : 'Mất kết nối'}
                          </span>
                        </div>
                      </div>

                      {player.isBot && me?.isHost && (
                        <button
                          type="button"
                          data-testid="remove-bot-btn"
                          disabled={!isConnected}
                          onClick={() => onRemoveBot(player.id)}
                          aria-label={`Xóa ${player.name}`}
                          title="Xóa Bot khỏi phòng"
                          className="min-w-[44px] min-h-[44px] shrink-0 rounded-xl bg-slate-900/70 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-white/10 hover:border-rose-400/40 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {Array.from({ length: emptySlotsCount }).map((_, idx) =>
                  me?.isHost ? (
                    <button
                      key={`empty-${idx}`}
                      type="button"
                      data-testid={`empty-slot-add-bot-${idx}`}
                      disabled={!isConnected}
                      onClick={onAddBot}
                      className="min-h-[68px] flex items-center justify-between gap-2 p-3 rounded-xl border border-dashed border-white/15 hover:border-violet-400/60 bg-slate-950/35 hover:bg-violet-500/10 text-slate-400 hover:text-violet-200 transition cursor-pointer disabled:opacity-45 group text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 shrink-0 rounded-xl border border-dashed border-white/20 group-hover:border-violet-400 group-hover:bg-violet-500/20 flex items-center justify-center transition">
                          <Plus className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-violet-300 flex items-center gap-1">
                            <Bot className="w-3.5 h-3.5 shrink-0" />
                            <span>+ Thêm Bot</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Hoặc chờ bạn bè vào bằng mã PIN
                          </div>
                        </div>
                      </div>
                    </button>
                  ) : (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[68px] flex items-center gap-3 p-3 rounded-xl border border-dashed border-white/10 bg-slate-950/30 text-slate-500"
                    >
                      <div className="w-11 h-11 rounded-xl border border-dashed border-white/15 flex items-center justify-center text-sm font-bold">
                        +
                      </div>
                      <div className="text-xs sm:text-sm font-medium">
                        Đang chờ người chơi...
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Token Switcher inside Lobby (ẩn với Khán giả) */}
              {!isSpectator && (
              <div className="mt-5 pt-4 border-t border-white/10">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Đổi quân cờ của bạn
                  </span>
                  <span className="text-xs text-slate-500">
                    Mỗi người một màu riêng
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PLAYER_TOKENS.map((option) => {
                    const owner = room.players.find((p) => p.tokenId === option.id);
                    const isMine = owner?.id === currentPlayerId;
                    const isTakenByOther = Boolean(owner && !isMine);

                    return (
                      <button
                        key={option.id}
                        type="button"
                        disabled={isTakenByOther || !isConnected}
                        onClick={() => onSelectToken(option.id)}
                        title={
                          isTakenByOther
                            ? `Đã được ${owner?.name} chọn`
                            : `${option.name} (${option.colorName})`
                        }
                        className={`min-h-[54px] flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border transition ${
                          isMine
                            ? 'shadow-md cursor-default'
                            : isTakenByOther
                              ? 'opacity-30 bg-slate-950/60 border-white/5 cursor-not-allowed'
                              : 'bg-slate-800/60 border-white/10 hover:border-white/30 cursor-pointer'
                        }`}
                        style={
                          isMine
                            ? {
                                borderColor: option.color,
                                backgroundColor: `${option.color}25`,
                              }
                            : undefined
                        }
                      >
                        <span
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white"
                          style={{ backgroundColor: option.color }}
                        >
                          <TokenVectorIcon tokenId={option.id} className="w-4 h-4" />
                        </span>
                        <span className="mt-1 text-[10.5px] font-semibold text-slate-200 truncate max-w-full">
                          {isTakenByOther ? owner?.name : option.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              )}
            </section>

            {/* Start Game & Rule Mode Control Card */}
            <section className="bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 p-4 sm:p-5 space-y-4">
              {/* Chọn / Hiển thị chế độ luật chơi trước khi bắt đầu */}
              <div className="space-y-2 pb-4 border-b border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-300">
                    <Scale className="w-3.5 h-3.5 text-emerald-400" />
                    Chế độ luật chơi
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {me?.isHost
                      ? 'Chủ phòng có thể đổi trước khi bắt đầu'
                      : 'Chỉ xem • Do chủ phòng thiết lập'}
                  </span>
                </div>

                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  role="radiogroup"
                  aria-label="Chế độ luật chơi trong phòng"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={room.ruleMode !== 'INTL'}
                    data-testid="lobby-rule-mode-vn"
                    disabled={!me?.isHost || !isConnected}
                    onClick={() => onSelectRuleMode('VN')}
                    className={`text-left p-3 rounded-xl border transition ${
                      room.ruleMode !== 'INTL'
                        ? 'bg-emerald-500/15 border-emerald-400/70 shadow-md'
                        : me?.isHost
                          ? 'bg-slate-950/45 border-white/10 hover:border-white/25'
                          : 'bg-slate-950/35 border-white/5 opacity-45'
                    } ${me?.isHost ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-extrabold text-white">
                        Luật Việt Nam (Dễ chơi)
                      </span>
                      {room.ruleMode !== 'INTL' && (
                        <span className="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300 leading-snug">
                      Vào ô đất trống có thể chọn Mua hoặc Bỏ qua (đất giữ nguyên trạng thái trống).
                    </p>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={room.ruleMode === 'INTL'}
                    data-testid="lobby-rule-mode-intl"
                    disabled={!me?.isHost || !isConnected}
                    onClick={() => onSelectRuleMode('INTL')}
                    className={`text-left p-3 rounded-xl border transition ${
                      room.ruleMode === 'INTL'
                        ? 'bg-amber-500/15 border-amber-400/70 shadow-md'
                        : me?.isHost
                          ? 'bg-slate-950/45 border-white/10 hover:border-white/25'
                          : 'bg-slate-950/35 border-white/5 opacity-45'
                    } ${me?.isHost ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-white">
                        <Gavel className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        Luật Quốc Tế (Chuẩn)
                      </span>
                      {room.ruleMode === 'INTL' && (
                        <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300 leading-snug">
                      Vào ô đất trống nếu không mua sẽ bắt buộc đưa ra Đấu giá công khai.
                    </p>
                  </button>
                </div>
              </div>

              {/* Cài đặt Thời gian mỗi lượt (Turn Timer) & Kiểu kết thúc (Truyền thống / Chơi nhanh) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pb-4 border-b border-white/10">
                {/* Turn Timer: Tắt / 30 giây / 45 giây (mặc định) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-300">
                      <Clock className="w-3.5 h-3.5 text-sky-400" />
                      Thời gian mỗi lượt
                    </span>
                    <span className="text-[10.5px] text-slate-400">
                      Hết giờ tự đánh giúp
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-3 gap-1.5"
                    role="radiogroup"
                    aria-label="Giới hạn thời gian mỗi lượt"
                  >
                    {(
                      [
                        { value: 0, label: 'Tắt' },
                        { value: 30, label: '30 giây' },
                        { value: 45, label: '45 giây' },
                      ] as const
                    ).map((opt) => {
                      const active = currentTurnLimit === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`lobby-turn-timer-${opt.value}`}
                          disabled={!me?.isHost || !isConnected}
                          onClick={() =>
                            onUpdateRoomSettings({ turnTimeLimitSec: opt.value })
                          }
                          className={`min-h-[42px] px-2 py-2 rounded-xl border text-xs font-extrabold transition flex flex-col items-center justify-center ${
                            active
                              ? 'bg-sky-500/20 border-sky-400/70 text-sky-100 shadow-sm'
                              : me?.isHost
                                ? 'bg-slate-950/45 border-white/10 text-slate-300 hover:border-white/25'
                                : 'bg-slate-950/35 border-white/5 text-slate-500 opacity-50'
                          } ${me?.isHost ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <span>{opt.label}</span>
                          {opt.value === 45 && (
                            <span className="text-[9px] font-bold text-sky-300/90 leading-none mt-0.5">
                              Mặc định
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Kiểu kết thúc: Truyền thống vs Chơi nhanh (20 vòng / 15 phút) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-300">
                      <Zap className="w-3.5 h-3.5 text-fuchsia-400" />
                      Kiểu kết thúc ván
                    </span>
                    <span className="text-[10.5px] text-slate-400">
                      {currentGameMode === 'fast' ? '20 vòng / 15 phút' : 'Còn 1 người thắng'}
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-2 gap-1.5"
                    role="radiogroup"
                    aria-label="Kiểu kết thúc ván đấu"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={currentGameMode === 'classic'}
                      data-testid="lobby-game-mode-classic"
                      disabled={!me?.isHost || !isConnected}
                      onClick={() => onUpdateRoomSettings({ gameMode: 'classic' })}
                      className={`min-h-[42px] text-left px-2.5 py-2 rounded-xl border transition ${
                        currentGameMode === 'classic'
                          ? 'bg-indigo-500/20 border-indigo-400/70 text-white shadow-sm'
                          : me?.isHost
                            ? 'bg-slate-950/45 border-white/10 text-slate-300 hover:border-white/25'
                            : 'bg-slate-950/35 border-white/5 text-slate-500 opacity-50'
                      } ${me?.isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                          <Trophy className="w-3 h-3 text-amber-400 shrink-0" />
                          Truyền thống
                        </span>
                        {currentGameMode === 'classic' && (
                          <Check className="w-3 h-3 text-indigo-300 shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-tight mt-0.5">
                        Đấu đến người cuối cùng
                      </p>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={currentGameMode === 'fast'}
                      data-testid="lobby-game-mode-fast"
                      disabled={!me?.isHost || !isConnected}
                      onClick={() => onUpdateRoomSettings({ gameMode: 'fast' })}
                      className={`min-h-[42px] text-left px-2.5 py-2 rounded-xl border transition ${
                        currentGameMode === 'fast'
                          ? 'bg-fuchsia-500/20 border-fuchsia-400/70 text-white shadow-sm'
                          : me?.isHost
                            ? 'bg-slate-950/45 border-white/10 text-slate-300 hover:border-white/25'
                            : 'bg-slate-950/35 border-white/5 text-slate-500 opacity-50'
                      } ${me?.isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                          <Zap className="w-3 h-3 text-fuchsia-300 shrink-0" />
                          Chơi nhanh
                        </span>
                        {currentGameMode === 'fast' && (
                          <Check className="w-3 h-3 text-fuchsia-300 shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-tight mt-0.5">
                        20 vòng / 15 phút • Tính tài sản
                      </p>
                    </button>
                  </div>
                </div>
              </div>

              {/* Tùy chỉnh Vốn khởi điểm (1.000tr / 1.500tr mặc định / 2.000tr) */}
              <div className="space-y-2 pb-4 border-b border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-300">
                    <Coins className="w-3.5 h-3.5 text-emerald-400" />
                    Vốn khởi điểm
                  </span>
                  <span className="text-[11px] font-mono-pin font-bold text-emerald-300">
                    {currentStartingMoney.toLocaleString('vi-VN')}tr / người
                  </span>
                </div>
                <div
                  className="grid grid-cols-3 gap-2"
                  role="radiogroup"
                  aria-label="Vốn khởi điểm mỗi người chơi"
                >
                  {(
                    [
                      { value: 1000, label: '1.000tr', sub: 'Kịch tính' },
                      { value: 1500, label: '1.500tr', sub: 'Mặc định' },
                      { value: 2000, label: '2.000tr', sub: 'Dư dả' },
                    ] as const
                  ).map((opt) => {
                    const active = currentStartingMoney === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`lobby-starting-money-${opt.value}`}
                        disabled={!me?.isHost || !isConnected}
                        onClick={() =>
                          onUpdateRoomSettings({ startingMoney: opt.value })
                        }
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl border transition flex flex-col items-center justify-center ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400/75 text-emerald-100 shadow-sm'
                            : me?.isHost
                              ? 'bg-slate-950/45 border-white/10 text-slate-300 hover:border-white/25'
                              : 'bg-slate-950/35 border-white/5 text-slate-500 opacity-50'
                        } ${me?.isHost ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <span className="font-mono-pin text-xs sm:text-sm font-black leading-none">
                          {opt.label}
                        </span>
                        <span
                          className={`text-[9.5px] font-bold leading-none mt-1 ${
                            active ? 'text-emerald-300' : 'text-slate-400'
                          }`}
                        >
                          {opt.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {me?.isHost ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-white">
                      Sẵn sàng bắt đầu ván đấu?
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-400">
                      {canStart
                        ? `Đã đủ ${connectedCount} người chơi trực tuyến. Bạn có thể bắt đầu ngay!`
                        : `Cần ít nhất ${room.minPlayers} người chơi trực tuyến để bật nút bắt đầu.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canStart || isStarting}
                    onClick={onStartGame}
                    className="w-full sm:w-auto min-h-[48px] shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-extrabold text-sm sm:text-base text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 active:scale-[0.99] disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed shadow-lg shadow-emerald-950/50 transition cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    {isStarting ? 'Đang khởi tạo...' : 'Bắt đầu ván đấu'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                      <Crown className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-extrabold text-white">
                        Đang chờ chủ phòng bắt đầu
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-400">
                        Chủ phòng{' '}
                        <span className="font-bold text-slate-200">
                          {host?.name ?? '...'}
                        </span>{' '}
                        sẽ nhấn bắt đầu khi mọi người đã sẵn sàng.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right: Live Quick Chat */}
          <div className="lg:col-span-5">
            <LobbyChat
              messages={room.chatMessages}
              currentPlayerId={currentPlayerId}
              disabled={!isConnected}
              onSendMessage={onSendChat}
            />
          </div>
        </div>
      </div>

      {showQrModal && (
        <InviteQrModal
          roomCode={room.code}
          inviteUrl={inviteUrl}
          copiedLink={copiedLink}
          copiedCode={copiedCode}
          onCopyLink={() => {
            void handleCopyInviteLink();
          }}
          onCopyCode={() => {
            void handleCopyCode();
          }}
          onClose={() => setShowQrModal(false)}
        />
      )}
    </div>
  );
}
