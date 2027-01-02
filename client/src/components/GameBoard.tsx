import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Bot,
  Box,
  Building2,
  CheckCircle2,
  Coins,
  Dices,
  Eye,
  Flag,
  Gavel,
  Gift,
  Handshake,
  HelpCircle,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageCircle,
  ScrollText,
  SkipForward,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  GAME_CONFIG,
  formatMoney,
} from '@shared/boardData';
import type {
  EmoteId,
  GameRoom,
  Player,
  PlayerEmoteEvent,
  TurnPhase,
} from '@shared/types';
import {
  clearConfetti,
  fireHotelConfetti,
  firePropertyBuyConfetti,
  fireVictoryConfetti,
} from '../lib/confetti';
import { soundEngine } from '../lib/sound';
import {
  loadBoardViewMode,
  loadSmoothMode,
  saveBoardViewMode,
  saveSmoothMode,
  type BoardViewMode,
} from '../lib/storage';
import { AssetManagerContent, AssetManagerModal } from './AssetManagerModal';
import { AuctionModal } from './AuctionModal';
import { Board2DGrid } from './Board2DGrid';
import type { TileFloatingDelta } from './BoardTileCell';
import { EmoteQuickBar } from './EmoteQuickBar';
import { GameLogPanel } from './GameLogPanel';
import { LobbyChat } from './LobbyChat';
import { PlayersPanel } from './PlayersPanel';
import {
  TitleDeedModal,
  type PropertyManagementCallbacks,
} from './TitleDeedModal';
import {
  TradeCreateModal,
  TradeIncomingModal,
  type TradeDraftPayload,
} from './TradeModal';
import { FastModeClockBadge, TurnTimerBadge } from './TurnTimerBadge';
import { VictoryModal } from './VictoryModal';

const Board3DViewport = lazy(() => import('./Board3DViewport'));

export interface GameActions extends PropertyManagementCallbacks {
  onRollDice: () => void;
  onPayJailBail: () => void;
  onUseJailCard: () => void;
  onBuyProperty: () => void;
  onSkipProperty: () => void;
  onResolveCard: () => void;
  onEndTurn: () => void;
  onAuctionBid: (amount: number) => void;
  onAuctionPass: () => void;
  onProposeTrade: (draft: TradeDraftPayload) => void;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
  onCancelTrade: () => void;
  onSettleDebt: () => void;
  onDeclareBankruptcy: () => void;
  onConvertDisconnectedToBot: (targetPlayerId: string) => void;
  onSkipDisconnectedTurn: (targetPlayerId: string) => void;
  onPlayAgain: () => void;
}

interface GameBoardProps {
  room: GameRoom;
  currentPlayerId: string;
  isSpectator?: boolean;
  isConnected: boolean;
  soundEnabled: boolean;
  errorMessage: string | null;
  activeEmotes: Record<string, PlayerEmoteEvent>;
  actions: GameActions;
  onToggleSound: () => void;
  onSendChat: (text: string) => void;
  onSendEmote: (emoteId: EmoteId) => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

type MobileNavTab = 'board' | 'assets' | 'trade' | 'social';

function getPhaseLabel(phase: TurnPhase): string {
  switch (phase) {
    case 'WAITING_ROLL':
      return 'Chờ tung xúc xắc';
    case 'MOVING':
      return 'Đang di chuyển';
    case 'DECISION_BUY':
      return 'Quyết định mua đất';
    case 'AUCTION':
      return 'Đang đấu giá trực tiếp';
    case 'CARD_EFFECT':
      return 'Rút thẻ sự kiện';
    case 'PAY_RENT':
      return 'Thanh toán tiền thuê';
    case 'DEBT_RESOLUTION':
      return 'Đang xử lý nợ';
    case 'END_TURN':
      return 'Kết thúc lượt';
  }
}

export function GameBoard({
  room,
  currentPlayerId,
  isSpectator: isSpectatorProp = false,
  isConnected,
  soundEnabled,
  errorMessage,
  activeEmotes,
  actions,
  onToggleSound,
  onSendChat,
  onSendEmote,
  onLeaveRoom,
  onOpenRules,
}: GameBoardProps) {
  const game = room.gameState!;
  const isIntlRule = room.ruleMode === 'INTL';
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
  const [showAssetManager, setShowAssetManager] = useState(false);
  const [tradeModalPartnerId, setTradeModalPartnerId] = useState<string | null>(null);
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);
  const [cardSheetDismissedId, setCardSheetDismissedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<BoardViewMode>(() =>
    loadBoardViewMode()
  );
  const [smoothMode, setSmoothMode] = useState<boolean>(() => loadSmoothMode());
  const smoothModeRef = useRef(smoothMode);
  smoothModeRef.current = smoothMode;

  useEffect(() => {
    if (smoothMode) {
      document.documentElement.dataset.smoothMode = 'true';
    } else {
      delete document.documentElement.dataset.smoothMode;
    }
  }, [smoothMode]);

  const handleSetViewMode = useCallback((mode: BoardViewMode) => {
    setViewMode(mode);
    saveBoardViewMode(mode);
  }, []);

  const handleFallbackTo2D = useCallback(() => {
    handleSetViewMode('2d');
  }, [handleSetViewMode]);

  const handleToggleSmoothMode = useCallback(() => {
    setSmoothMode((prev) => {
      const next = !prev;
      saveSmoothMode(next);
      if (next) clearConfetti();
      return next;
    });
  }, []);

  // Điều hướng Bottom Navigation 4 tab cho Mobile (< lg) & 2 tab Chat | Nhật ký trên Desktop (lg+)
  const [mobileNav, setMobileNav] = useState<MobileNavTab>('board');
  const [mobileSocialSubTab, setMobileSocialSubTab] = useState<'log' | 'chat'>('chat');
  const [desktopSocialTab, setDesktopSocialTab] = useState<'chat' | 'log'>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [desktopUnreadChatCount, setDesktopUnreadChatCount] = useState(0);

  const [floatingDeltas, setFloatingDeltas] = useState<
    Array<{ id: string; playerId: string; tileId: number; amount: number }>
  >([]);

  // Giữ danh sách timer độc lập để cập nhật room.players liên tiếp không hủy nhầm timer dọn chữ số bay
  const floatingTimersRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    const timers = floatingTimersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  // Theo dõi biến động tiền mặt của từng người chơi để bắn chữ số bay (+tr / -tr)
  const prevMoneyMapRef = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (!prevMoneyMapRef.current) {
      const initial = new Map<string, number>();
      for (const p of room.players) initial.set(p.id, p.money);
      prevMoneyMapRef.current = initial;
      return;
    }

    const prevMap = prevMoneyMapRef.current;
    const spawned: Array<{
      id: string;
      playerId: string;
      tileId: number;
      amount: number;
    }> = [];
    const now = Date.now();

    for (const p of room.players) {
      const prev = prevMap.get(p.id);
      if (prev !== undefined && prev !== p.money) {
        const delta = p.money - prev;
        spawned.push({
          id: `${p.id}-${now}-${Math.random().toString(36).slice(2, 6)}`,
          playerId: p.id,
          tileId: p.position,
          amount: delta,
        });
      }
      prevMap.set(p.id, p.money);
    }

    if (spawned.length === 0) return;

    setFloatingDeltas((curr) => [...curr.slice(-8), ...spawned]);
    const spawnedIds = new Set(spawned.map((s) => s.id));
    const timer = window.setTimeout(() => {
      floatingTimersRef.current.delete(timer);
      setFloatingDeltas((curr) => curr.filter((item) => !spawnedIds.has(item.id)));
    }, 1500);
    floatingTimersRef.current.add(timer);
  }, [room.players]);

  // Theo dõi tin nhắn chat mới để hiện chấm đỏ trên tab Chat ở Mobile & Desktop
  const lastSeenChatCountRef = useRef<number>(room.chatMessages.length);
  useEffect(() => {
    const currentLen = room.chatMessages.length;
    if (currentLen > lastSeenChatCountRef.current) {
      const added = room.chatMessages.slice(lastSeenChatCountRef.current);
      const newFromOthers = added.filter(
        (m) => m.type === 'user' && m.senderId !== currentPlayerId
      );
      if (newFromOthers.length > 0) {
        if (!(mobileNav === 'social' && mobileSocialSubTab === 'chat')) {
          setUnreadChatCount((prev) => prev + newFromOthers.length);
        }
        if (desktopSocialTab !== 'chat') {
          setDesktopUnreadChatCount((prev) => prev + newFromOthers.length);
        }
      }
    }
    lastSeenChatCountRef.current = currentLen;
  }, [room.chatMessages, currentPlayerId, mobileNav, mobileSocialSubTab, desktopSocialTab]);

  // Xóa chấm đỏ khi mở tab Chat trên Mobile
  useEffect(() => {
    if (mobileNav === 'social' && mobileSocialSubTab === 'chat') {
      setUnreadChatCount(0);
    }
  }, [mobileNav, mobileSocialSubTab]);

  // Xóa chấm đỏ khi mở tab Chat trên Desktop
  useEffect(() => {
    if (desktopSocialTab === 'chat') {
      setDesktopUnreadChatCount(0);
    }
  }, [desktopSocialTab]);

  useEffect(() => {
    if (game.turnPhase !== 'DEBT_RESOLUTION') {
      setConfirmBankrupt(false);
    }
  }, [game.turnPhase]);

  // Kích hoạt âm thanh & pháo giấy nhẹ theo từng sự kiện mới trong Game Log
  const lastSoundLogIdRef = useRef<string | null>(
    game.logs[game.logs.length - 1]?.id ?? null
  );
  useEffect(() => {
    if (game.logs.length === 0) return;
    const latest = game.logs[game.logs.length - 1];
    if (latest.id === lastSoundLogIdRef.current) return;
    lastSoundLogIdRef.current = latest.id;

    switch (latest.type) {
      case 'buy':
        soundEngine.playBuyProperty();
        if (!smoothModeRef.current) firePropertyBuyConfetti();
        break;
      case 'build':
        soundEngine.playCashDing();
        if (
          !smoothModeRef.current &&
          latest.text.toLowerCase().includes('khách sạn')
        ) {
          fireHotelConfetti();
        }
        break;
      case 'trade':
      case 'mortgage':
        soundEngine.playCashDing();
        break;
      case 'card':
        soundEngine.playCardDraw();
        break;
      case 'jail':
      case 'debt':
      case 'bankrupt':
        soundEngine.playJail();
        break;
      case 'rent':
      case 'tax':
        soundEngine.playPayMoney();
        break;
      case 'auction':
        if (latest.text.includes('thắng đấu giá')) {
          soundEngine.playBuyProperty();
          if (!smoothModeRef.current) firePropertyBuyConfetti();
        } else if (latest.text.includes('trả giá')) {
          soundEngine.playAuctionBid();
        }
        break;
      default:
        break;
    }
  }, [game.logs]);

  // Âm thanh & pháo giấy chiến thắng khi kết thúc ván
  const prevStatusRef = useRef(room.status);
  useEffect(() => {
    if (prevStatusRef.current !== 'finished' && room.status === 'finished') {
      soundEngine.playVictory();
      if (!smoothModeRef.current) fireVictoryConfetti();
    }
    prevStatusRef.current = room.status;
  }, [room.status]);

  const activePlayerId = game.turnOrder[game.currentTurnIndex] ?? room.players[0]?.id;
  const activePlayer = room.players.find((p) => p.id === activePlayerId) ?? null;
  const me = room.players.find((p) => p.id === currentPlayerId) ?? null;
  const isSpectator = Boolean(isSpectatorProp || !me);
  const spectatorCount = room.spectators?.length ?? 0;
  const isMyTurn =
    !isSpectator &&
    room.status === 'playing' &&
    activePlayer?.id === currentPlayerId &&
    !me?.isBankrupt;
  const isDebtorMe = Boolean(
    !isSpectator &&
      me &&
      game.turnPhase === 'DEBT_RESOLUTION' &&
      game.debt?.debtorId === me.id
  );
  const canOpenTrade =
    !isSpectator &&
    room.status === 'playing' &&
    Boolean(me && !me.isBankrupt) &&
    game.turnPhase !== 'MOVING' &&
    game.turnPhase !== 'AUCTION' &&
    !game.pendingTrade &&
    room.players.filter((p) => !p.isBankrupt && p.id !== me?.id).length > 0;

  const myOwnedCount = useMemo(
    () =>
      Object.values(game.properties).filter((p) => p.ownerId === currentPlayerId)
        .length,
    [game.properties, currentPlayerId]
  );

  const playersById = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  const floatingByTile = useMemo(() => {
    const map = new Map<number, TileFloatingDelta>();
    for (const item of floatingDeltas) {
      map.set(item.tileId, { id: item.id, amount: item.amount });
    }
    return map;
  }, [floatingDeltas]);

  const floatingByPlayer = useMemo(() => {
    const map = new Map<string, TileFloatingDelta>();
    for (const item of floatingDeltas) {
      map.set(item.playerId, { id: item.id, amount: item.amount });
    }
    return map;
  }, [floatingDeltas]);

  const highlightedTileId =
    game.pendingBuy?.tileId ??
    game.auction?.tileId ??
    (game.turnPhase === 'PAY_RENT'
      ? (game.lastRentPayment?.tileId ?? null)
      : null);

  const handleSelectTile = useCallback((tileId: number) => {
    setSelectedTileId(tileId);
  }, []);

  const handleCloseTitleDeed = useCallback(() => {
    setSelectedTileId(null);
  }, []);

  const selectedTile =
    selectedTileId !== null ? BOARD_TILES[selectedTileId] ?? null : null;
  const selectedOwnership =
    selectedTileId !== null ? game.properties[selectedTileId] : undefined;
  const selectedOwner = selectedOwnership
    ? playersById.get(selectedOwnership.ownerId)
    : undefined;

  const pendingBuyTile = game.pendingBuy
    ? BOARD_TILES[game.pendingBuy.tileId] ?? null
    : null;
  const canAffordPendingBuy = Boolean(
    me && game.pendingBuy && me.money >= game.pendingBuy.price
  );

  const incomingTrade =
    game.pendingTrade && game.pendingTrade.toPlayerId === currentPlayerId
      ? game.pendingTrade
      : null;
  const outgoingTrade =
    game.pendingTrade && game.pendingTrade.fromPlayerId === currentPlayerId
      ? game.pendingTrade
      : null;

  const latestLog = game.logs[game.logs.length - 1] ?? null;

  const openTradeWith = useCallback((partnerId?: string) => {
    setTradeModalPartnerId(partnerId ?? null);
    setShowTradeModal(true);
  }, []);

  const handleOpenAssets = useCallback(() => {
    setShowAssetManager(true);
  }, []);

  const handleCloseAssets = useCallback(() => {
    setShowAssetManager(false);
  }, []);

  const handleCloseTrade = useCallback(() => {
    setShowTradeModal(false);
    setTradeModalPartnerId(null);
  }, []);

  const managementCallbacks: PropertyManagementCallbacks = useMemo(
    () => ({
      onBuildHouse: actions.onBuildHouse,
      onSellHouse: actions.onSellHouse,
      onMortgage: actions.onMortgage,
      onUnmortgage: actions.onUnmortgage,
    }),
    [actions]
  );

  // Bảng hành động theo trạng thái (bọc useCallback để truyền xuống Board2DGrid/Board3DViewport ổn định)
  const renderActionPanel = useCallback(
    (isMobileDock: boolean) => {
    if (room.status === 'finished') {
      const winner = game.winnerId ? playersById.get(game.winnerId) : null;
      return (
        <div className="rounded-2xl bg-amber-400/20 border border-amber-300/60 p-3 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-amber-300 font-extrabold text-sm sm:text-base">
            <Trophy className="w-5 h-5" />
            {winner ? `${winner.name} chiến thắng!` : 'Ván đấu kết thúc'}
          </div>
          <p className="text-xs text-amber-100/85">
            Ván đấu đã hoàn tất — xem bảng tổng kết tài sản.
          </p>
        </div>
      );
    }

    if (isSpectator) {
      return (
        <div
          data-testid="spectator-passive-panel"
          className="rounded-2xl bg-sky-500/15 border border-sky-400/40 px-3.5 py-2.5 text-center space-y-1 shadow-inner"
        >
          <div className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold text-sky-200">
            <Eye className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Đang xem (Khán giả)</span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-300">
            Lượt của <strong className="text-white">{activePlayer?.name ?? '...'}</strong> •{' '}
            {getPhaseLabel(game.turnPhase)}
          </p>
        </div>
      );
    }

    // DEBT_RESOLUTION
    if (game.turnPhase === 'DEBT_RESOLUTION' && game.debt) {
      const debtor = playersById.get(game.debt.debtorId);
      const creditor = game.debt.creditorId
        ? playersById.get(game.debt.creditorId)
        : null;
      const canSettleNow = Boolean(debtor && debtor.money >= 0);

      return (
        <div
          data-testid="debt-resolution-panel"
          className="rounded-2xl bg-rose-500/20 border-2 border-rose-400/80 p-3 space-y-2.5 animate-card-reveal"
        >
          <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold text-rose-100">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {debtor?.name} nợ {creditor ? creditor.name : 'Ngân hàng'} (
              {formatMoney(game.debt.amountOwed, true)})
            </span>
          </div>
          <div className="text-center text-xs text-rose-100/90">
            Số dư hiện tại:{' '}
            <strong
              className={`font-mono-pin text-sm ${
                (debtor?.money ?? 0) < 0 ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {formatMoney(debtor?.money ?? 0)}
            </strong>
          </div>

          {isDebtorMe ? (
            <div className="space-y-2">
              {canSettleNow ? (
                <button
                  type="button"
                  data-testid="settle-debt-btn"
                  disabled={!isConnected}
                  onClick={actions.onSettleDebt}
                  className="w-full min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-emerald-950 bg-gradient-to-b from-emerald-300 to-emerald-400 hover:from-emerald-200 hover:to-emerald-300 border-b-4 border-emerald-700 active:border-b-0 active:translate-y-1 shadow-lg transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Đã đủ tiền — Xác nhận trả nợ!
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      isMobileDock
                        ? setMobileNav('assets')
                        : setShowAssetManager(true)
                    }
                    className="min-h-[44px] py-2 px-2.5 rounded-xl font-extrabold text-xs text-slate-950 bg-gradient-to-b from-amber-300 to-amber-400 hover:from-amber-200 hover:to-amber-300 border-b-4 border-amber-700 active:border-b-0 active:translate-y-1 transition-all inline-flex items-center justify-center gap-1 cursor-pointer shadow"
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    Bán nhà / Thế chấp
                  </button>
                  <button
                    type="button"
                    disabled={!canOpenTrade}
                    onClick={() => openTradeWith()}
                    className="min-h-[44px] py-2 px-2.5 rounded-xl font-extrabold text-xs text-white bg-gradient-to-b from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 border-b-4 border-sky-800 active:border-b-0 active:translate-y-1 disabled:opacity-45 transition-all inline-flex items-center justify-center gap-1 cursor-pointer shadow"
                  >
                    <Handshake className="w-4 h-4 shrink-0" />
                    Giao dịch cứu nợ
                  </button>
                </div>
              )}

              <button
                type="button"
                data-testid="declare-bankruptcy-btn"
                disabled={!isConnected}
                onClick={() => {
                  if (!confirmBankrupt) {
                    setConfirmBankrupt(true);
                  } else {
                    actions.onDeclareBankruptcy();
                  }
                }}
                className={`w-full min-h-[44px] py-2 px-3 rounded-xl font-extrabold text-xs transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  confirmBankrupt
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 border-b-4 border-rose-900 active:border-b-0 active:translate-y-1 text-white animate-pulse shadow-lg'
                    : 'bg-rose-950/80 hover:bg-rose-900/90 text-rose-200 border border-rose-400/50 border-b-4 border-b-rose-950 active:border-b-0 active:translate-y-1'
                }`}
              >
                <Flag className="w-4 h-4" />
                {confirmBankrupt
                  ? 'Bấm lần nữa để XÁC NHẬN PHÁ SẢN'
                  : 'Tuyên bố Phá sản'}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-center text-rose-100/80">
                Đang chờ <strong>{debtor?.name}</strong> xoay xở trả nợ hoặc tuyên bố phá sản...
              </p>
              {me?.isHost &&
                debtor &&
                !debtor.isConnected &&
                !debtor.isBot &&
                !debtor.isBankrupt && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      data-testid="convert-bot-btn"
                      onClick={() => actions.onConvertDisconnectedToBot(debtor.id)}
                      className="min-h-[42px] py-2 px-2.5 rounded-xl font-extrabold text-xs text-white bg-gradient-to-b from-violet-500 to-purple-700 hover:from-violet-400 hover:to-purple-600 border-b-4 border-purple-950 active:border-b-0 active:translate-y-1 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Bot className="w-4 h-4 shrink-0" />
                      Chuyển thành Bot AI
                    </button>
                    {canSettleNow && (
                      <button
                        type="button"
                        data-testid="skip-turn-btn"
                        onClick={() => actions.onSkipDisconnectedTurn(debtor.id)}
                        className="min-h-[42px] py-2 px-2.5 rounded-xl font-extrabold text-xs text-slate-950 bg-gradient-to-b from-amber-300 to-amber-500 hover:from-amber-200 hover:to-amber-400 border-b-4 border-amber-800 active:border-b-0 active:translate-y-1 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4 shrink-0" />
                        Xác nhận & qua lượt
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'AUCTION' && game.auction) {
      const tile = BOARD_TILES[game.auction.tileId];
      return (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 px-3 py-2.5 text-center text-xs sm:text-sm font-bold text-amber-200 inline-flex items-center justify-center gap-1.5 w-full">
          <Gavel className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Đang mở phiên đấu giá {tile?.name}...</span>
        </div>
      );
    }

    // Nếu người đang giữ lượt bị mất kết nối -> hiện cảnh báo và nút cứu bàn cho Chủ phòng (không bao giờ treo ván)
    if (
      activePlayer &&
      !isMyTurn &&
      !activePlayer.isConnected &&
      !activePlayer.isBot &&
      !activePlayer.isBankrupt &&
      game.turnPhase !== 'MOVING'
    ) {
      return (
        <div
          data-testid="disconnected-turn-banner"
          className="rounded-2xl bg-amber-500/15 border-2 border-amber-400/60 p-3 space-y-2.5 animate-card-reveal shadow-xl"
        >
          <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold text-amber-200">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
            <span>{activePlayer.name} đang mất kết nối...</span>
          </div>
          {me?.isHost ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="convert-bot-btn"
                onClick={() => actions.onConvertDisconnectedToBot(activePlayer.id)}
                className="min-h-[44px] py-2 px-2.5 rounded-xl font-extrabold text-xs text-white bg-gradient-to-b from-violet-500 to-purple-700 hover:from-violet-400 hover:to-purple-600 border-b-4 border-purple-950 active:border-b-0 active:translate-y-1 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer shadow"
              >
                <Bot className="w-4 h-4 shrink-0" />
                Chuyển Bot AI
              </button>
              <button
                type="button"
                data-testid="skip-turn-btn"
                onClick={() => actions.onSkipDisconnectedTurn(activePlayer.id)}
                className="min-h-[44px] py-2 px-2.5 rounded-xl font-extrabold text-xs text-slate-950 bg-gradient-to-b from-amber-300 to-amber-500 hover:from-amber-200 hover:to-amber-400 border-b-4 border-amber-800 active:border-b-0 active:translate-y-1 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer shadow"
              >
                <SkipForward className="w-4 h-4 shrink-0" />
                Bỏ qua lượt
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-center text-amber-100/80">
              Đang chờ {activePlayer.name} kết nối lại hoặc Chủ phòng xử lý...
            </p>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'CARD_EFFECT' && game.activeCard) {
      const { card } = game.activeCard;
      const isChance = card.deck === 'chance';
      const cardAnimKey = `${game.turnNumber}-${card.id}`;
      return (
        <div className="card-3d-stage w-full">
          <div
            key={cardAnimKey}
            data-testid="active-card-panel"
            className={`animate-card-flip-in rounded-2xl border p-3 text-center space-y-2 backdrop-blur-md shadow-2xl ${
              isChance
                ? 'bg-gradient-to-br from-amber-500/20 via-orange-600/15 to-slate-900/90 border-amber-400/60'
                : 'bg-gradient-to-br from-sky-500/20 via-indigo-600/15 to-slate-900/90 border-sky-400/60'
            }`}
          >
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-950/60 border border-white/15 text-slate-100">
              {isChance ? (
                <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Gift className="w-3.5 h-3.5 text-sky-400" />
              )}
              <span>{isChance ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận'}</span>
            </div>
            <div className="text-sm sm:text-base font-extrabold text-white leading-tight">
              {card.title}
            </div>
            <p className="text-xs text-slate-200 leading-snug">{card.description}</p>

            {isMyTurn ? (
              <button
                type="button"
                disabled={!isConnected}
                onClick={actions.onResolveCard}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm bg-gradient-to-b from-indigo-400 via-indigo-500 to-violet-600 hover:from-indigo-300 hover:to-violet-500 border-b-4 border-indigo-900 active:border-b-0 active:translate-y-1 text-white shadow-xl transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                Áp dụng thẻ bài
              </button>
            ) : (
              <div className="text-[11px] text-slate-400 font-medium">
                Đang chờ {activePlayer?.name} áp dụng thẻ...
              </div>
            )}
          </div>
        </div>
      );
    }

    if (game.turnPhase === 'DECISION_BUY' && pendingBuyTile && game.pendingBuy) {
      const colorHex =
        pendingBuyTile.type === 'property'
          ? COLOR_GROUP_META[pendingBuyTile.colorGroup].hex
          : pendingBuyTile.type === 'station'
            ? '#64748B'
            : '#0EA5E9';

      return (
        <div
          data-testid="decision-buy-panel"
          className="rounded-2xl bg-slate-800/80 backdrop-blur-md border border-white/15 p-3 space-y-2.5 shadow-xl animate-card-reveal"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-3 h-8 rounded-md shrink-0 border border-white/25"
                style={{ backgroundColor: colorHex }}
              />
              <div className="text-left min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                  {pendingBuyTile.name}
                </div>
                <div className="text-[11px] text-slate-300">
                  Ô #{pendingBuyTile.id} • Giá mua:{' '}
                  <strong className="text-emerald-300 font-mono-pin">
                    {formatMoney(game.pendingBuy.price)}
                  </strong>
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid="decision-buy-deed-btn"
              onClick={() => handleSelectTile(pendingBuyTile.id)}
              className="shrink-0 min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 border border-white/15 transition cursor-pointer"
            >
              Sổ Đỏ
            </button>
          </div>

          {isMyTurn ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="buy-property-btn"
                disabled={!isConnected || !canAffordPendingBuy}
                onClick={actions.onBuyProperty}
                className="min-h-[48px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-white bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1 disabled:opacity-40 disabled:cursor-not-allowed shadow-xl shadow-emerald-950/60 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" />
                {canAffordPendingBuy
                  ? `Mua (${game.pendingBuy.price}tr)`
                  : 'Không đủ tiền'}
              </button>
              {isIntlRule ? (
                <button
                  type="button"
                  data-testid="auction-trigger-btn"
                  disabled={!isConnected}
                  onClick={actions.onSkipProperty}
                  className="min-h-[48px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-slate-950 bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 hover:from-amber-200 hover:to-orange-400 border-b-4 border-orange-800 active:border-b-0 active:translate-y-1 shadow-xl shadow-orange-950/50 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Gavel className="w-4 h-4 shrink-0" />
                  Đấu giá
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="skip-property-btn"
                  disabled={!isConnected}
                  onClick={actions.onSkipProperty}
                  className="min-h-[48px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-slate-100 bg-gradient-to-b from-slate-600 via-slate-700 to-slate-800 hover:from-slate-500 hover:to-slate-700 border-b-4 border-slate-950 active:border-b-0 active:translate-y-1 shadow-xl shadow-slate-950/60 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <SkipForward className="w-4 h-4 shrink-0" />
                  Bỏ qua
                </button>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-300 text-center">
              Đang chờ <strong className="text-white">{activePlayer?.name}</strong>{' '}
              {isIntlRule
                ? 'quyết định mua hoặc đấu giá...'
                : 'quyết định mua hoặc bỏ qua...'}
            </div>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'PAY_RENT' && game.lastRentPayment) {
      const payer = playersById.get(game.lastRentPayment.fromPlayerId);
      const owner = playersById.get(game.lastRentPayment.toPlayerId);
      const tile = BOARD_TILES[game.lastRentPayment.tileId];
      return (
        <div
          data-testid="pay-rent-panel"
          className="rounded-2xl bg-rose-500/15 border border-rose-400/45 p-3 text-center space-y-2 animate-card-reveal"
        >
          <div className="text-xs sm:text-sm font-extrabold text-rose-100">
            {payer?.name} trả{' '}
            <span className="text-rose-300 font-mono-pin">
              {formatMoney(game.lastRentPayment.amount)}
            </span>{' '}
            cho {owner?.name}
          </div>
          <div className="text-[11px] text-slate-300">
            {tile?.name} • {game.lastRentPayment.detail}
          </div>
          {isMyTurn && (
            <button
              type="button"
              disabled={!isConnected}
              onClick={actions.onEndTurn}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1 text-white shadow-lg transition-all cursor-pointer"
            >
              {game.hasExtraTurn ? 'Tung tiếp (Được đôi!)' : 'Kết thúc lượt'}
            </button>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'WAITING_ROLL') {
      if (!isMyTurn) {
        return (
          <div className="rounded-2xl bg-slate-800/65 border border-white/10 px-3 py-2.5 text-center text-xs sm:text-sm text-slate-300">
            Đang chờ <strong className="text-white">{activePlayer?.name}</strong> tung xúc xắc...
          </div>
        );
      }

      if (me?.inJail) {
        const canBail = me.money >= GAME_CONFIG.JAIL_BAIL_AMOUNT;
        const hasJailCard = me.getOutOfJailCards > 0;
        return (
          <div
            data-testid="jail-options-panel"
            className="rounded-2xl bg-rose-500/15 border border-rose-400/40 p-3 space-y-2"
          >
            <div className="text-xs font-extrabold text-rose-200 text-center">
              Bạn đang ở Nhà Tù (Lượt thử {me.jailTurns + 1}/3)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!isConnected}
                onClick={actions.onRollDice}
                className="min-h-[46px] py-2.5 px-2.5 rounded-xl font-extrabold text-xs bg-gradient-to-b from-indigo-400 to-violet-600 hover:from-indigo-300 hover:to-violet-500 border-b-4 border-indigo-900 active:border-b-0 active:translate-y-1 text-white shadow-lg transition-all inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Dices className="w-4 h-4 shrink-0" />
                Tung đôi
              </button>
              <button
                type="button"
                disabled={!isConnected || !canBail}
                onClick={actions.onPayJailBail}
                className="min-h-[46px] py-2.5 px-2.5 rounded-xl font-extrabold text-xs bg-gradient-to-b from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1 text-white shadow-lg transition-all inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Coins className="w-4 h-4 shrink-0" />
                Nộp 50tr
              </button>
              <button
                type="button"
                disabled={!isConnected || !hasJailCard}
                onClick={actions.onUseJailCard}
                className="min-h-[46px] py-2.5 px-2.5 rounded-xl font-extrabold text-xs bg-gradient-to-b from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 border-b-4 border-blue-900 active:border-b-0 active:translate-y-1 text-white shadow-lg transition-all inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                Thẻ ({me.getOutOfJailCards})
              </button>
            </div>
          </div>
        );
      }

      return (
        <button
          type="button"
          data-testid="roll-dice-btn"
          disabled={!isConnected}
          onClick={actions.onRollDice}
          className="w-full min-h-[52px] py-3 px-6 rounded-2xl font-black text-sm sm:text-base tracking-wide text-slate-950 bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 hover:from-amber-200 hover:via-amber-300 hover:to-orange-400 border-b-4 border-orange-800 active:border-b-0 active:translate-y-1 disabled:opacity-50 shadow-[0_12px_28px_-6px_rgba(245,158,11,0.65)] transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Dices className="w-5 h-5" />
          Tung Xúc Xắc
        </button>
      );
    }

    if (game.turnPhase === 'MOVING') {
      return (
        <div className="rounded-2xl bg-emerald-950/75 border border-emerald-400/35 px-3.5 py-2.5 text-center text-xs sm:text-sm font-bold text-emerald-200 shadow-inner">
          {activePlayer?.name} đang di chuyển quân cờ...
        </div>
      );
    }

    return isMyTurn ? (
      <button
        type="button"
        data-testid="end-turn-btn"
        disabled={!isConnected}
        onClick={actions.onEndTurn}
        className={`w-full min-h-[52px] py-3 px-6 rounded-2xl font-black text-sm sm:text-base tracking-wide border-b-4 active:border-b-0 active:translate-y-1 shadow-xl transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
          game.hasExtraTurn && !me?.inJail
            ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 hover:from-amber-200 hover:to-orange-400 border-orange-800 text-slate-950 shadow-amber-950/60'
            : 'bg-gradient-to-b from-emerald-400 via-emerald-500 to-teal-600 hover:from-emerald-300 hover:to-teal-500 border-emerald-900 text-white shadow-emerald-950/60'
        }`}
      >
        {game.hasExtraTurn && !me?.inJail ? (
          <>
            <Dices className="w-5 h-5" />
            Tung tiếp (Được Đôi!)
          </>
        ) : (
          <>
            <CheckCircle2 className="w-5 h-5" />
            Kết thúc lượt
          </>
        )}
      </button>
    ) : (
      <div className="rounded-2xl bg-slate-950/55 border border-emerald-400/20 px-3.5 py-2.5 text-center text-xs sm:text-sm text-emerald-100/85">
        Đang chờ <strong className="text-white">{activePlayer?.name}</strong> kết thúc lượt...
      </div>
    );
    },
    [
      room.status,
      game.winnerId,
      game.turnPhase,
      game.debt,
      game.auction,
      game.activeCard,
      game.turnNumber,
      game.pendingBuy,
      game.lastRentPayment,
      game.hasExtraTurn,
      playersById,
      isDebtorMe,
      isConnected,
      isMyTurn,
      isSpectator,
      isIntlRule,
      me,
      activePlayer,
      pendingBuyTile,
      canAffordPendingBuy,
      canOpenTrade,
      confirmBankrupt,
      actions,
      openTradeWith,
      handleSelectTile,
    ]
  );

  const desktopActionPanel = useMemo(
    () => renderActionPanel(false),
    [renderActionPanel]
  );

  const disconnectedMidGamePlayers = useMemo(() => {
    if (room.status !== 'playing' || !me?.isHost) return [];
    return room.players.filter(
      (p) => !p.isConnected && !p.isBot && !p.isHost && !p.isBankrupt
    );
  }, [room.status, room.players, me?.isHost]);

  const renderStatusBanners = (compact = false) => (
    <>
      {disconnectedMidGamePlayers.length > 0 && (
        <div
          data-testid="host-disconnected-players-banner"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-950/85 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-xs sm:text-sm'
          } text-amber-100 shadow-lg shrink-0`}
        >
          <span className="font-semibold inline-flex items-center gap-1.5 min-w-0">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
            <span className="truncate">
              Mất kết nối:{' '}
              <strong className="text-white">
                {disconnectedMidGamePlayers.map((p) => p.name).join(', ')}
              </strong>
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {disconnectedMidGamePlayers.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`banner-convert-bot-${p.id}`}
                onClick={() => actions.onConvertDisconnectedToBot(p.id)}
                className={`${
                  compact ? 'min-h-[34px] px-2.5 py-1' : 'min-h-[40px] px-3 py-1.5'
                } inline-flex items-center gap-1 rounded-xl bg-violet-600 hover:bg-violet-500 border border-violet-300/40 text-white font-extrabold text-xs cursor-pointer shrink-0 transition`}
              >
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {disconnectedMidGamePlayers.length === 1
                    ? 'Chuyển Bot AI'
                    : `Bot: ${p.name}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {outgoingTrade && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border border-indigo-400/40 bg-indigo-950/92 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-xs sm:text-sm'
          } text-indigo-100 shadow-lg shrink-0`}
        >
          <span className="font-semibold truncate inline-flex items-center gap-1.5">
            <Handshake className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>
              Đang chờ{' '}
              <strong className="text-white">
                {playersById.get(outgoingTrade.toPlayerId)?.name ?? 'đối phương'}
              </strong>{' '}
              phản hồi giao dịch...
            </span>
          </span>
          <button
            type="button"
            onClick={actions.onCancelTrade}
            className={`${
              compact ? 'min-h-[34px] px-2.5 py-1' : 'min-h-[40px] px-3 py-1.5'
            } inline-flex items-center gap-1 rounded-xl bg-white/10 border border-white/15 hover:bg-white/20 text-white font-bold text-xs cursor-pointer shrink-0`}
          >
            <X className="w-3.5 h-3.5" />
            Hủy
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-2xl border border-rose-400/45 bg-rose-950/92 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-xs sm:text-sm'
          } text-rose-100 shadow-lg shrink-0`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span className="font-medium">{errorMessage}</span>
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-dvh desktop-viewport-shell flex flex-col pt-safe lg:pt-1.5 pb-20 pb-mobile-nav lg:pb-1.5 px-2 sm:px-3 lg:px-3 overflow-x-hidden touch-scroll">
      <div className="w-full max-w-[1600px] mx-auto flex-1 min-h-0 flex flex-col gap-2 sm:gap-2.5 lg:gap-1.5">
        {/* Top Header gọn nhẹ: 2 hàng thoáng gọn trên Mobile & Tablet (<1024px) chống đè chữ, 1 hàng gọn trên Desktop */}
        <header
          data-testid="game-topbar"
          className="shrink-0 bg-slate-900/90 backdrop-blur-sm rounded-2xl shadow-xl border border-white/10 px-2 sm:px-3 py-1.5 lg:min-h-[46px] lg:px-3 lg:py-1 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5"
        >
          {/* Hàng 1 trái (<1024px) / Đầu thanh (Desktop): Mã phòng + Tiêu đề */}
          <div className="order-1 flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
            <span
              data-testid="topbar-room-code"
              className="font-mono-pin text-[11px] sm:text-sm font-extrabold tracking-widest px-2 py-1 sm:px-2.5 sm:py-1 rounded-xl bg-indigo-500/20 text-indigo-200 border border-indigo-400/40 shrink-0"
            >
              {room.code}
            </span>
            <h1 className="hidden sm:block text-sm lg:text-base font-extrabold text-white truncate">
              Cờ Tỷ Phú VN
            </h1>
          </div>

          {/* Hàng 2 (Mobile & Tablet <1024px, chiếm trọn bề ngang để Trực tuyến và Ví bạn không bao giờ đè nhau) / Giữa thanh (Desktop >=1024px) */}
          <div
            data-testid="topbar-meta-row"
            className="order-3 lg:order-2 w-full lg:w-auto lg:flex-1 min-w-0 flex flex-wrap lg:flex-nowrap items-center justify-between lg:justify-start gap-x-2 lg:gap-x-1.5 gap-y-1 pt-1.5 lg:pt-0 border-t border-white/10 lg:border-t-0"
          >
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 min-w-0">
              <span
                data-testid="topbar-turn-badge"
                className="text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 shrink-0 whitespace-nowrap"
              >
                Lượt #{game.turnNumber}
              </span>
              <span
                data-testid="rule-mode-badge"
                title={
                  isIntlRule
                    ? 'Luật Quốc Tế: Không mua ô đất trống sẽ đưa ra Đấu giá'
                    : 'Luật Việt Nam: Có thể bấm Bỏ qua nếu không muốn mua ô đất trống'
                }
                className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${
                  isIntlRule
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/35'
                    : 'bg-teal-500/20 text-teal-200 border-teal-400/35'
                }`}
              >
                {isIntlRule ? 'Luật: Quốc Tế' : 'Luật: Việt Nam'}
              </span>
              {room.gameMode === 'fast' && (
                <FastModeClockBadge
                  roundNumber={game.roundNumber ?? 1}
                  maxRounds={game.maxRounds ?? GAME_CONFIG.FAST_MODE_MAX_ROUNDS}
                  gameEndsAt={game.gameEndsAt ?? null}
                  clockSyncedAt={game.clockSyncedAt}
                />
              )}
              <span
                data-testid="topbar-connection-status"
                title={isConnected ? 'Đang trực tuyến' : 'Đang kết nối lại...'}
                className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap ${
                  isConnected ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {isConnected ? (
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                )}
                <span
                  className={
                    room.gameMode === 'fast'
                      ? 'hidden sm:inline lg:hidden 2xl:inline'
                      : 'hidden sm:inline'
                  }
                >
                  {isConnected ? 'Trực tuyến' : 'Kết nối lại...'}
                </span>
              </span>
              {spectatorCount > 0 && !isSpectator && (
                <span
                  data-testid="topbar-spectator-count"
                  title={`${spectatorCount} khán giả đang theo dõi ván đấu`}
                  className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/30 shrink-0 whitespace-nowrap"
                >
                  <Eye className="w-3 h-3 shrink-0" />
                  <span>{spectatorCount}</span>
                </span>
              )}
              <span className="hidden 2xl:inline text-[11px] text-slate-400 truncate">
                • Bấm từng ô đất để xem Sổ Đỏ
              </span>
            </div>

            {isSpectator ? (
              <div
                data-testid="spectator-mode-badge"
                className="inline-flex items-center gap-1 text-[10.5px] sm:text-xs font-extrabold text-sky-200 px-2.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/45 shrink-0 whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>Đang xem (Khán giả)</span>
              </div>
            ) : me ? (
              <div
                data-testid="topbar-mobile-wallet"
                className="relative inline-flex items-center gap-1 text-[10.5px] sm:text-xs font-bold text-emerald-300 font-mono-pin px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 shrink-0 whitespace-nowrap"
              >
                <span>
                  Ví: {formatMoney(me.money, true)} • {myOwnedCount} sổ
                </span>
                {(() => {
                  const myDelta = floatingByPlayer.get(me.id);
                  if (!myDelta) return null;
                  return (
                    <span
                      key={myDelta.id}
                      aria-hidden="true"
                      className={`animate-money-float pointer-events-none absolute right-2 -top-2 z-30 whitespace-nowrap font-mono-pin text-[11px] font-black px-1.5 py-0.5 rounded-full border shadow ${
                        myDelta.amount >= 0
                          ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                          : 'bg-rose-600 text-white border-rose-300'
                      }`}
                    >
                      {myDelta.amount >= 0
                        ? `+${myDelta.amount}tr`
                        : `${myDelta.amount}tr`}
                    </span>
                  );
                })()}
              </div>
            ) : null}
          </div>

          {/* Hàng 1 phải (<1024px) / Cuối thanh (Desktop): Cụm nút 2D/3D, Luật chơi, Âm thanh, Rời phòng */}
          <div
            data-testid="topbar-controls"
            className="order-2 lg:order-3 flex items-center gap-1 sm:gap-1.5 shrink-0"
          >
            {/* Nút chuyển đổi nhanh góc nhìn bàn cờ 2D / 3D (chỉ tác động cục bộ, giữ nguyên state & Realtime) */}
            <div
              data-testid="view-mode-toggle"
              role="group"
              aria-label="Chuyển đổi chế độ xem 2D hoặc 3D"
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-950/85 border border-white/15 shadow-inner shrink-0"
            >
              <button
                type="button"
                data-testid="view-mode-2d"
                aria-pressed={viewMode === '2d'}
                title="Chế độ bàn cờ 2D truyền thống (mặc định, siêu mượt)"
                onClick={() => handleSetViewMode('2d')}
                className={`min-h-[40px] lg:min-h-[30px] px-2.5 sm:px-3 rounded-[10px] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                  viewMode === '2d'
                    ? 'bg-gradient-to-b from-emerald-400 to-teal-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>2D</span>
              </button>
              <button
                type="button"
                data-testid="view-mode-3d"
                aria-pressed={viewMode === '3d'}
                title="Chế độ bàn cờ 3D góc nhìn thứ ba (Three.js)"
                onClick={() => handleSetViewMode('3d')}
                className={`min-h-[40px] lg:min-h-[30px] px-2.5 sm:px-3 rounded-[10px] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                  viewMode === '3d'
                    ? 'bg-gradient-to-b from-indigo-400 to-violet-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Box className="w-3.5 h-3.5 shrink-0" />
                <span>3D</span>
              </button>
            </div>

            <button
              type="button"
              data-testid="smooth-mode-toggle-btn"
              aria-pressed={smoothMode}
              onClick={handleToggleSmoothMode}
              aria-label={
                smoothMode
                  ? 'Tắt Chế độ Mượt'
                  : 'Bật Chế độ Mượt (Giảm hiệu ứng)'
              }
              title={
                smoothMode
                  ? 'Đang bật Chế độ Mượt (tắt blur, pháo giấy & giảm hiệu ứng nặng cho máy yếu)'
                  : 'Bật Chế độ Mượt (Giảm hiệu ứng để giữ 60fps trên máy yếu / điện thoại)'
              }
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] lg:min-w-[36px] lg:min-h-[34px] px-2 sm:px-2.5 rounded-xl border inline-flex items-center justify-center gap-1 text-xs font-bold transition cursor-pointer ${
                smoothMode
                  ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/35'
                  : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Zap
                className={`w-4 h-4 shrink-0 ${
                  smoothMode ? 'text-emerald-300' : ''
                }`}
              />
              <span className="hidden xl:inline">Mượt</span>
            </button>

            <button
              type="button"
              data-testid="open-rules-btn"
              onClick={onOpenRules}
              aria-label="Luật chơi và Phiên bản"
              title="Luật chơi 40 ô, Bảng giá & Thông tin phiên bản"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] lg:min-w-[36px] lg:min-h-[34px] px-2 sm:px-2.5 rounded-xl border border-indigo-400/35 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline">Luật chơi</span>
            </button>

            <button
              type="button"
              data-testid="sound-toggle-btn"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              title={soundEnabled ? 'Đang bật âm thanh (nhấn để tắt)' : 'Đang tắt âm thanh (nhấn để bật)'}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] lg:min-w-[36px] lg:min-h-[34px] px-2 sm:px-2.5 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                soundEnabled
                  ? 'bg-indigo-500/20 border-indigo-400/35 text-indigo-200 hover:bg-indigo-500/30'
                  : 'bg-slate-800/80 border-white/10 text-slate-400 hover:bg-slate-800'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              <span className="hidden xl:inline">
                {soundEnabled ? 'Âm thanh' : 'Tắt tiếng'}
              </span>
            </button>

            <button
              type="button"
              data-testid="leave-room-btn"
              onClick={onLeaveRoom}
              aria-label="Rời phòng"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] lg:min-w-[36px] lg:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 rounded-xl text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-400/30 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Rời phòng</span>
            </button>
          </div>
        </header>

        {/* Mobile banners */}
        {(disconnectedMidGamePlayers.length > 0 || outgoingTrade || errorMessage) && (
          <div className="lg:hidden space-y-2">{renderStatusBanners(false)}</div>
        )}

        {/* MAIN LAYOUT: Desktop bàn cờ lớn + Cột phải gọn cố định / Mobile 4-Tab Views */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:items-stretch lg:justify-center gap-2.5 sm:gap-3">
          {/* TAB 1 (Mobile) & CỘT TRÁI (Desktop): BÀN CỜ 2D CHUẨN MONOPOLY HOẶC 3D GÓC NHÌN THỨ BA */}
          <div
            className={`${
              mobileNav === 'board' ? 'flex' : 'hidden lg:flex'
            } flex-col lg:flex-1 lg:min-w-0 lg:min-h-0 lg:items-center lg:justify-center gap-2.5`}
          >
            {viewMode === '3d' ? (
              <div className="w-full h-[52dvh] min-h-[340px] sm:h-[calc(100dvh-188px)] sm:max-h-[580px] lg:h-[calc(100dvh-68px)] lg:max-h-[calc(100dvh-68px)] lg:flex-1 board-modern-shell rounded-2xl p-1 sm:p-1.5 flex overflow-hidden">
                <Suspense
                  fallback={
                    <div
                      data-testid="board-3d-loading"
                      className="w-full h-full rounded-xl bg-slate-950/90 flex flex-col items-center justify-center gap-2 text-slate-300"
                    >
                      <Box className="w-8 h-8 text-indigo-400 animate-spin" />
                      <span className="text-xs font-bold">
                        Đang khởi tạo bàn cờ 3D...
                      </span>
                    </div>
                  }
                >
                  <Board3DViewport
                    room={room}
                    activePlayer={activePlayer}
                    isMyTurn={isMyTurn}
                    highlightedTileId={highlightedTileId}
                    isRolling={game.turnPhase === 'MOVING'}
                    smoothMode={smoothMode}
                    activeEmotes={activeEmotes}
                    phaseLabel={getPhaseLabel(game.turnPhase)}
                    onSelectTile={handleSelectTile}
                    onFallbackTo2D={handleFallbackTo2D}
                    renderActionPanel={renderActionPanel}
                  />
                </Suspense>
              </div>
            ) : (
              <Board2DGrid
                players={room.players}
                playersById={playersById}
                properties={game.properties}
                activePlayer={activePlayer}
                isMyTurn={isMyTurn}
                turnPhase={game.turnPhase}
                phaseLabel={getPhaseLabel(game.turnPhase)}
                statusMessage={game.statusMessage}
                lastDice={game.lastDice}
                lastMove={game.lastMove}
                activeCard={game.activeCard}
                chanceDeckCount={game.chanceDeck.length}
                communityChestDeckCount={game.communityChestDeck.length}
                highlightedTileId={highlightedTileId}
                floatingByTile={floatingByTile}
                activeEmotes={activeEmotes}
                turnDeadlineAt={game.turnDeadlineAt}
                turnTimerDurationMs={game.turnTimerDurationMs}
                clockSyncedAt={game.clockSyncedAt}
                smoothMode={smoothMode}
                onSelectTile={handleSelectTile}
                actionPanelNode={desktopActionPanel}
              />
            )}

            {/* Mobile Thumb-Friendly Action Dock (< sm) */}
            <div className="sm:hidden bg-slate-900/90 rounded-2xl border border-white/10 p-3 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="truncate">
                  Lượt của <strong className="text-white">{activePlayer?.name}</strong>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <TurnTimerBadge
                    deadlineAt={game.turnDeadlineAt}
                    durationMs={game.turnTimerDurationMs}
                    clockSyncedAt={game.clockSyncedAt}
                    isMyTurn={isMyTurn}
                    compact
                  />
                  <span className="font-semibold text-indigo-300">
                    {getPhaseLabel(game.turnPhase)}
                  </span>
                </div>
              </div>
              {renderActionPanel(true)}
              {!isSpectator && (
                <EmoteQuickBar
                  disabled={!isConnected}
                  compact
                  onSendEmote={onSendEmote}
                />
              )}

              {latestLog && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNav('social');
                    setMobileSocialSubTab('log');
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-slate-300 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <ScrollText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">{latestLog.text}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-bold text-indigo-300">
                    Xem log
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* TAB 2 (Mobile Inline): TÀI SẢN CỦA TÔI */}
          {me && (
            <div
              data-testid="mobile-assets-view"
              className={`${
                mobileNav === 'assets' ? 'block' : 'hidden'
              } lg:hidden bg-slate-900/90 rounded-2xl shadow-xl border border-white/10 p-4 space-y-3`}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-emerald-400" />
                    Tài sản của tôi
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Số dư:{' '}
                    <strong
                      className={`font-mono-pin ${
                        me.money < 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {formatMoney(me.money)}
                    </strong>{' '}
                    • {myOwnedCount} sổ đỏ
                  </p>
                </div>
                {isDebtorMe && (
                  <button
                    type="button"
                    onClick={() => setMobileNav('board')}
                    className="min-h-[44px] px-3 rounded-xl bg-rose-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Về trả nợ
                  </button>
                )}
              </div>

              <AssetManagerContent
                player={me}
                game={game}
                isMyTurn={isMyTurn}
                isConnected={isConnected}
                management={managementCallbacks}
                onInspectTile={handleSelectTile}
              />
            </div>
          )}

          {/* TAB 3 (Mobile): GIAO DỊCH & NGƯỜI CHƠI */}
          <div
            data-testid="mobile-trade-view"
            className={`${mobileNav === 'trade' ? 'block' : 'hidden'} lg:hidden`}
          >
            <PlayersPanel
              mode="mobile"
              roomStatus={room.status}
              turnOrder={game.turnOrder}
              turnPhase={game.turnPhase}
              auction={game.auction}
              playersById={playersById}
              properties={game.properties}
              activePlayerId={activePlayer?.id ?? null}
              currentPlayerId={currentPlayerId}
              me={me}
              myOwnedCount={myOwnedCount}
              canOpenTrade={canOpenTrade}
              floatingByPlayer={floatingByPlayer}
              activeEmotes={activeEmotes}
              onSelectTile={handleSelectTile}
              onOpenAssets={handleOpenAssets}
              onOpenTrade={openTradeWith}
              onConvertDisconnectedToBot={actions.onConvertDisconnectedToBot}
              onSkipDisconnectedTurn={actions.onSkipDisconnectedTurn}
            />
          </div>

          {/* TAB 4 (Mobile): LỊCH SỬ & CHAT */}
          <div
            data-testid="mobile-social-view"
            className={`${
              mobileNav === 'social' ? 'block' : 'hidden'
            } lg:hidden space-y-3`}
          >
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-900/80 border border-white/10">
              <button
                type="button"
                onClick={() => setMobileSocialSubTab('log')}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mobileSocialSubTab === 'log'
                    ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ScrollText className="w-4 h-4" />
                Nhật ký ({game.logs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSocialSubTab('chat');
                  setUnreadChatCount(0);
                }}
                className={`relative min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mobileSocialSubTab === 'chat'
                    ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MessageCircle className="w-4 h-4" />
                Chat ({room.chatMessages.length})
                {unreadChatCount > 0 && (
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                )}
              </button>
            </div>

            {mobileSocialSubTab === 'log' ? (
              <GameLogPanel
                logs={game.logs}
                variant="card"
                heightClass="h-[420px]"
              />
            ) : (
              <LobbyChat
                messages={room.chatMessages}
                currentPlayerId={currentPlayerId}
                disabled={!isConnected}
                onSendMessage={onSendChat}
                title="Chat trong ván"
                heightClass="h-[360px]"
              />
            )}
          </div>

          {/* CỘT PHẢI GỌN GÀNG (Desktop lg+): Cố định 324–340px, nhường tối đa không gian cho bàn cờ */}
          <aside className="hidden lg:flex lg:flex-col lg:w-[324px] xl:w-[340px] shrink-0 min-h-0 gap-2">
            {(disconnectedMidGamePlayers.length > 0 || outgoingTrade || errorMessage) &&
              renderStatusBanners(true)}

            <PlayersPanel
              mode="desktop"
              roomStatus={room.status}
              turnOrder={game.turnOrder}
              turnPhase={game.turnPhase}
              auction={game.auction}
              playersById={playersById}
              properties={game.properties}
              activePlayerId={activePlayer?.id ?? null}
              currentPlayerId={currentPlayerId}
              me={me}
              myOwnedCount={myOwnedCount}
              canOpenTrade={canOpenTrade}
              floatingByPlayer={floatingByPlayer}
              activeEmotes={activeEmotes}
              onSelectTile={handleSelectTile}
              onOpenAssets={handleOpenAssets}
              onOpenTrade={openTradeWith}
              onConvertDisconnectedToBot={actions.onConvertDisconnectedToBot}
              onSkipDisconnectedTurn={actions.onSkipDisconnectedTurn}
            />

            {/* Thanh thả Emote nhanh đồng bộ Realtime (ẩn với Khán giả) */}
            {!isSpectator && (
              <EmoteQuickBar
                disabled={!isConnected}
                onSendEmote={onSendEmote}
              />
            )}

            {/* Khung dưới dạng 2 Tab: Chat | Nhật ký */}
            <div className="flex-[0.9] min-h-[220px] min-w-0 bg-slate-900/90 rounded-2xl shadow-xl border border-white/10 flex flex-col overflow-hidden">
              <div className="shrink-0 p-1.5 bg-slate-950/55 border-b border-white/10 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  data-testid="desktop-tab-chat"
                  onClick={() => {
                    setDesktopSocialTab('chat');
                    setDesktopUnreadChatCount(0);
                  }}
                  className={`relative min-h-[34px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    desktopSocialTab === 'chat'
                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Chat</span>
                  <span className="font-mono-pin text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-slate-200">
                    {room.chatMessages.length}
                  </span>
                  {desktopUnreadChatCount > 0 && (
                    <span
                      data-testid="desktop-unread-chat-dot"
                      className="w-2 h-2 rounded-full bg-rose-500"
                    />
                  )}
                </button>

                <button
                  type="button"
                  data-testid="desktop-tab-log"
                  onClick={() => setDesktopSocialTab('log')}
                  className={`min-h-[34px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    desktopSocialTab === 'log'
                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5" />
                  <span>Nhật ký</span>
                  <span className="font-mono-pin text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-slate-200">
                    {game.logs.length}
                  </span>
                </button>
              </div>

              {desktopSocialTab === 'chat' ? (
                <LobbyChat
                  messages={room.chatMessages}
                  currentPlayerId={currentPlayerId}
                  disabled={!isConnected}
                  onSendMessage={onSendChat}
                  title="Chat trong ván"
                  compact
                  fillHeight
                  embedded
                />
              ) : (
                <GameLogPanel
                  logs={game.logs}
                  variant="card"
                  fillHeight
                  embedded
                />
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (Đồng bộ nền #090E1A & xanh ngọc) */}
      <nav
        data-testid="mobile-bottom-nav"
        aria-label="Điều hướng chính trên điện thoại"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#090E1A]/95 backdrop-blur-xl border-t border-white/10 px-2 pt-1.5 pb-safe shadow-2xl"
      >
        <div
          className={`grid ${
            isSpectator ? 'grid-cols-3' : 'grid-cols-4'
          } gap-1 max-w-lg mx-auto`}
        >
          <button
            type="button"
            data-testid="nav-tab-board"
            onClick={() => setMobileNav('board')}
            className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'board'
                ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-950/60'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>Bàn cờ</span>
          </button>

          {!isSpectator && (
            <button
              type="button"
              data-testid="nav-tab-assets"
              onClick={() => setMobileNav('assets')}
              className={`relative min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
                mobileNav === 'assets'
                  ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-950/60'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-5 h-5" />
              <span>Tài sản</span>
              {isDebtorMe ? (
                <span className="absolute top-1.5 right-3 w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
              ) : myOwnedCount > 0 ? (
                <span
                  className={`absolute top-1 right-2.5 text-[9px] font-extrabold px-1.5 rounded-full ${
                    mobileNav === 'assets'
                      ? 'bg-slate-950/80 text-white'
                      : 'bg-emerald-500 text-slate-950'
                  }`}
                >
                  {myOwnedCount}
                </span>
              ) : null}
            </button>
          )}

          <button
            type="button"
            data-testid="nav-tab-trade"
            onClick={() => setMobileNav('trade')}
            className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'trade'
                ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-950/60'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <Handshake className="w-5 h-5" />
            <span>{isSpectator ? 'Người chơi' : 'Giao dịch'}</span>
          </button>

          <button
            type="button"
            data-testid="nav-tab-social"
            onClick={() => {
              setMobileNav('social');
              if (unreadChatCount > 0) {
                setMobileSocialSubTab('chat');
                setUnreadChatCount(0);
              }
            }}
            className={`relative min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'social'
                ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-950/60'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
            <span>Nhật ký</span>
            {unreadChatCount > 0 && (
              <span
                data-testid="unread-chat-dot"
                aria-label={`${unreadChatCount} tin nhắn mới`}
                className="absolute top-1.5 right-3 w-3 h-3 rounded-full bg-rose-500 ring-2 ring-slate-950"
              />
            )}
          </button>
        </div>
      </nav>

      {/* Modal Sổ Đỏ */}
      {selectedTile && (
        <TitleDeedModal
          tile={selectedTile}
          ownership={selectedOwnership}
          owner={selectedOwner}
          currentPlayer={me}
          game={game}
          isMyTurn={isMyTurn}
          isConnected={isConnected}
          management={managementCallbacks}
          onClose={handleCloseTitleDeed}
        />
      )}

      {/* Modal Quản lý Tài sản (Desktop) */}
      {showAssetManager && me && (
        <AssetManagerModal
          player={me}
          game={game}
          isMyTurn={isMyTurn}
          isConnected={isConnected}
          management={managementCallbacks}
          onInspectTile={handleSelectTile}
          onClose={handleCloseAssets}
        />
      )}

      {/* Modal Đấu giá thời gian thực */}
      {room.status === 'playing' &&
        game.turnPhase === 'AUCTION' &&
        game.auction && (
          <AuctionModal
            auction={game.auction}
            players={room.players}
            currentPlayerId={currentPlayerId}
            isConnected={isConnected}
            onBid={actions.onAuctionBid}
            onPass={actions.onAuctionPass}
          />
        )}

      {/* Modal Tạo đề nghị Giao dịch */}
      {showTradeModal && me && (
        <TradeCreateModal
          me={me}
          players={room.players}
          game={game}
          isConnected={isConnected}
          initialPartnerId={tradeModalPartnerId ?? undefined}
          onSubmitTrade={actions.onProposeTrade}
          onClose={handleCloseTrade}
        />
      )}

      {/* Popup Nhận đề nghị Giao dịch */}
      {incomingTrade &&
        playersById.get(incomingTrade.fromPlayerId) &&
        me && (
          <TradeIncomingModal
            trade={incomingTrade}
            fromPlayer={playersById.get(incomingTrade.fromPlayerId)!}
            toPlayer={me}
            isConnected={isConnected}
            onRespond={actions.onRespondTrade}
          />
        )}

      {/* Mobile Bottom Sheet cho Thẻ Cơ Hội / Khí Vận để dễ đọc rõ trên điện thoại */}
      {room.status === 'playing' &&
        game.turnPhase === 'CARD_EFFECT' &&
        game.activeCard &&
        cardSheetDismissedId !==
          `${game.turnNumber}-${game.activeCard.card.id}` && (
          <div
            data-testid="mobile-card-sheet"
            className="sm:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Chi tiết thẻ bài"
          >
            <div
              className={`w-full rounded-t-3xl shadow-2xl border-t-2 p-5 pb-safe space-y-4 animate-sheet-up bg-slate-900/95 backdrop-blur-xl text-slate-100 ${
                game.activeCard.card.deck === 'chance'
                  ? 'border-amber-400'
                  : 'border-sky-400'
              }`}
            >
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full ${
                    game.activeCard.card.deck === 'chance'
                      ? 'bg-amber-500/25 text-amber-300 border border-amber-400/40'
                      : 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                  }`}
                >
                  {game.activeCard.card.deck === 'chance' ? (
                    <HelpCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Gift className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {game.activeCard.card.deck === 'chance'
                      ? 'Thẻ Cơ Hội'
                      : 'Thẻ Khí Vận'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCardSheetDismissedId(
                      `${game.turnNumber}-${game.activeCard!.card.id}`
                    )
                  }
                  aria-label="Thu gọn thẻ bài"
                  className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 rounded-full hover:bg-white/10 text-slate-400 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-extrabold text-white leading-tight">
                  {game.activeCard.card.title}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {game.activeCard.card.description}
                </p>
              </div>

              {isMyTurn ? (
                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={actions.onResolveCard}
                  className="w-full min-h-[48px] py-3 px-4 rounded-2xl font-extrabold text-sm text-white bg-gradient-to-b from-indigo-400 to-violet-600 hover:from-indigo-300 hover:to-violet-500 border-b-4 border-indigo-900 active:border-b-0 active:translate-y-1 shadow-lg transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-5 h-5" />
                  Áp dụng thẻ bài
                </button>
              ) : (
                <div className="rounded-xl bg-slate-800/80 border border-white/10 py-3 px-4 text-center text-xs font-semibold text-slate-300">
                  Đang chờ <strong className="text-white">{activePlayer?.name}</strong> áp dụng thẻ...
                </div>
              )}
            </div>
          </div>
        )}

      {/* Màn hình Chiến thắng & Tổng kết tài sản */}
      {room.status === 'finished' && (
        <VictoryModal
          room={room}
          currentPlayerId={currentPlayerId}
          onPlayAgain={actions.onPlayAgain}
          onLeaveRoom={onLeaveRoom}
        />
      )}
    </div>
  );
}
