import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Bot,
  Box,
  Building2,
  Bus,
  CheckCircle2,
  Coins,
  Crown,
  Dices,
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
  getColorGroupTiles,
  getTokenOption,
} from '@shared/boardData';
import type {
  GameRoom,
  Player,
  PropertyColorGroup,
  TurnPhase,
} from '@shared/types';
import {
  fireHotelConfetti,
  firePropertyBuyConfetti,
  fireVictoryConfetti,
} from '../lib/confetti';
import { soundEngine } from '../lib/sound';
import {
  loadBoardViewMode,
  saveBoardViewMode,
  type BoardViewMode,
} from '../lib/storage';
import { AssetManagerContent, AssetManagerModal } from './AssetManagerModal';
import { AuctionModal } from './AuctionModal';
import {
  BoardTileCell,
  EMPTY_TILE_TOKENS,
  getTileGridPosition,
  type TileFloatingDelta,
  type TileLandingRipple,
  type TileTokenItem,
} from './BoardTileCell';
import { DiceDisplay } from './DiceDisplay';
import { GameLogPanel } from './GameLogPanel';
import { LobbyChat } from './LobbyChat';
import {
  TitleDeedModal,
  type PropertyManagementCallbacks,
} from './TitleDeedModal';
import { TokenVectorIcon } from './TokenVectorIcon';
import {
  TradeCreateModal,
  TradeIncomingModal,
  type TradeDraftPayload,
} from './TradeModal';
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
  isConnected: boolean;
  soundEnabled: boolean;
  errorMessage: string | null;
  actions: GameActions;
  onToggleSound: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onOpenRules: () => void;
}

type MobileNavTab = 'board' | 'assets' | 'trade' | 'social';

const COLOR_GROUP_ORDER: PropertyColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

// Tính sẵn vị trí lưới 11x11 cho 40 ô cờ một lần duy nhất
const TILE_GRID_POSITIONS = BOARD_TILES.map((tile) =>
  getTileGridPosition(tile.id)
);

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
  isConnected,
  soundEnabled,
  errorMessage,
  actions,
  onToggleSound,
  onSendChat,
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

  const handleSetViewMode = useCallback((mode: BoardViewMode) => {
    setViewMode(mode);
    saveBoardViewMode(mode);
  }, []);

  // Điều hướng Bottom Navigation 4 tab cho Mobile (< lg) & 2 tab Chat | Nhật ký trên Desktop (lg+)
  const [mobileNav, setMobileNav] = useState<MobileNavTab>('board');
  const [mobileSocialSubTab, setMobileSocialSubTab] = useState<'log' | 'chat'>('chat');
  const [desktopSocialTab, setDesktopSocialTab] = useState<'chat' | 'log'>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [desktopUnreadChatCount, setDesktopUnreadChatCount] = useState(0);

  const [isRollingAnim, setIsRollingAnim] = useState(false);
  const [animPosition, setAnimPosition] = useState<{
    playerId: string;
    tileId: number;
    stepTick: number;
  } | null>(null);
  const [landingRipple, setLandingRipple] = useState<{
    tileId: number;
    id: string;
    color: string;
  } | null>(null);
  const [floatingDeltas, setFloatingDeltas] = useState<
    Array<{ id: string; playerId: string; tileId: number; amount: number }>
  >([]);

  const playersRef = useRef(room.players);
  playersRef.current = room.players;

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

  // Hoạt ảnh bước nhảy từng ô + âm thanh bước đi Web Audio
  // Chỉ phụ thuộc vào moveId (primitive) để các cập nhật state khác (mua đất, chat...) không hủy ngang vòng lặp di chuyển
  const lastMoveRef = useRef(game.lastMove);
  lastMoveRef.current = game.lastMove;
  const lastMoveId = game.lastMove?.moveId ?? null;
  const lastAnimatedMoveIdRef = useRef<string | null>(lastMoveId);
  useEffect(() => {
    const move = lastMoveRef.current;
    if (!move || !lastMoveId || lastMoveId === lastAnimatedMoveIdRef.current) return;
    lastAnimatedMoveIdRef.current = lastMoveId;

    const totalSteps = Math.abs(move.steps);
    if (totalSteps === 0) {
      setAnimPosition(null);
      return;
    }

    const direction = move.steps > 0 ? 1 : -1;
    const stepDelay = Math.max(48, Math.min(125, Math.floor(820 / totalSteps)));
    let currentStep = 0;
    let settleTimer: number | null = null;

    setAnimPosition({ playerId: move.playerId, tileId: move.from, stepTick: 0 });

    const interval = window.setInterval(() => {
      currentStep += 1;
      const nextPos =
        (((move.from + direction * currentStep) % GAME_CONFIG.BOARD_SIZE) +
          GAME_CONFIG.BOARD_SIZE) %
        GAME_CONFIG.BOARD_SIZE;
      setAnimPosition({
        playerId: move.playerId,
        tileId: nextPos,
        stepTick: currentStep,
      });
      if (totalSteps <= 12 || currentStep % 2 === 1 || currentStep === totalSteps) {
        soundEngine.playStep(currentStep);
      }

      if (currentStep >= totalSteps) {
        window.clearInterval(interval);
        const mover = playersRef.current.find((p) => p.id === move.playerId);
        const rippleId = `${move.moveId}-land`;
        setLandingRipple({
          tileId: nextPos,
          id: rippleId,
          color: mover?.color ?? '#FCD34D',
        });
        window.setTimeout(() => {
          setLandingRipple((curr) => (curr?.id === rippleId ? null : curr));
        }, 720);
        settleTimer = window.setTimeout(() => setAnimPosition(null), 160);
      }
    }, stepDelay);

    return () => {
      window.clearInterval(interval);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      setAnimPosition(null);
    };
  }, [lastMoveId]);

  // Hoạt ảnh lắc xúc xắc + âm thanh xúc xắc
  const lastRollIdRef = useRef<string | null>(game.lastDice?.rollId ?? null);
  useEffect(() => {
    const rollId = game.lastDice?.rollId ?? null;
    if (!rollId || rollId === lastRollIdRef.current) return;
    lastRollIdRef.current = rollId;
    soundEngine.playDiceRoll();
    setIsRollingAnim(true);
    const timer = setTimeout(() => setIsRollingAnim(false), 520);
    return () => clearTimeout(timer);
  }, [game.lastDice?.rollId]);

  // Kích hoạt âm thanh theo từng sự kiện mới trong Game Log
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
        soundEngine.playCashDing();
        firePropertyBuyConfetti();
        break;
      case 'build':
        soundEngine.playCashDing();
        if (latest.text.toLowerCase().includes('khách sạn')) {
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
          soundEngine.playCashDing();
          firePropertyBuyConfetti();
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
      fireVictoryConfetti();
    }
    prevStatusRef.current = room.status;
  }, [room.status]);

  const activePlayerId = game.turnOrder[game.currentTurnIndex] ?? room.players[0]?.id;
  const activePlayer = room.players.find((p) => p.id === activePlayerId) ?? null;
  const me = room.players.find((p) => p.id === currentPlayerId) ?? null;
  const isMyTurn =
    room.status === 'playing' &&
    activePlayer?.id === currentPlayerId &&
    !me?.isBankrupt;
  const isDebtorMe = Boolean(
    me &&
      game.turnPhase === 'DEBT_RESOLUTION' &&
      game.debt?.debtorId === me.id
  );
  const canOpenTrade =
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

  // Nhóm quân cờ theo từng ô để chỉ các ô thay đổi quân mới re-render
  const tokensByTile = useMemo(() => {
    const map = new Map<number, TileTokenItem[]>();
    const turnPlayerId = activePlayer?.id ?? null;
    for (const p of room.players) {
      if (p.isBankrupt) continue;
      const isMoving = animPosition?.playerId === p.id;
      const tileId = isMoving ? animPosition.tileId : p.position;
      const item: TileTokenItem = {
        id: p.id,
        tokenId: p.tokenId,
        color: p.color,
        isMoving,
        stepTick: isMoving ? animPosition.stepTick : 0,
        isTurnPlayer: p.id === turnPlayerId,
      };
      const existing = map.get(tileId);
      if (existing) {
        existing.push(item);
      } else {
        map.set(tileId, [item]);
      }
    }
    return map;
  }, [room.players, animPosition, activePlayer?.id]);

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

  const activeStandingTileId = activePlayer
    ? animPosition?.playerId === activePlayer.id
      ? animPosition.tileId
      : activePlayer.position
    : null;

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

  const managementCallbacks: PropertyManagementCallbacks = useMemo(
    () => ({
      onBuildHouse: actions.onBuildHouse,
      onSellHouse: actions.onSellHouse,
      onMortgage: actions.onMortgage,
      onUnmortgage: actions.onUnmortgage,
    }),
    [actions]
  );

  // Bảng hành động theo trạng thái (tất cả nút >= 44px trên mobile)
  const renderActionPanel = (isMobileDock: boolean) => {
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
              onClick={() => handleSelectTile(pendingBuyTile.id)}
              className="shrink-0 min-h-[34px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 border border-white/10 transition cursor-pointer"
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
  };

  // HUD Người chơi & Tài sản (dạng chấm màu nhóm đất kiểu Richup.io, đồng bộ Dark Glassmorphism)
  const renderPlayersSection = (mode: 'desktop' | 'mobile') => {
    const isDesktop = mode === 'desktop';
    const showQuickTradePerPlayer = !isDesktop;

    return (
      <section
        className={
          isDesktop
            ? 'flex-[1.15] min-h-0 bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 flex flex-col overflow-hidden'
            : 'bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 p-4 space-y-3'
        }
      >
        <div
          className={
            isDesktop
              ? 'shrink-0 px-3 py-2 border-b border-white/10 bg-slate-950/45 space-y-1.5'
              : 'flex items-center justify-between gap-2'
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-white truncate">
                Người chơi & Tài sản
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {Object.keys(game.properties).length}/28 ô đã có chủ • Chạm chấm màu xem Sổ Đỏ
              </p>
            </div>
            {!isDesktop && me && !me.isBankrupt && (
              <button
                type="button"
                disabled={!canOpenTrade}
                onClick={() => openTradeWith()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white disabled:opacity-35 inline-flex items-center gap-1.5 shadow-lg cursor-pointer shrink-0"
              >
                <Handshake className="w-4 h-4" />
                Giao dịch
              </button>
            )}
          </div>

          {/* Nút thao tác Tài sản & Giao dịch nổi khối 3D trên đầu cột phải Desktop */}
          {isDesktop && me && !me.isBankrupt && room.status === 'playing' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="open-assets-btn"
                onClick={() => setShowAssetManager(true)}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1 text-white shadow-md transition-all cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Tài sản ({myOwnedCount})</span>
              </button>

              <button
                type="button"
                data-testid="open-trade-btn"
                disabled={!canOpenTrade}
                onClick={() => openTradeWith()}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-b from-indigo-400 to-violet-600 hover:from-indigo-300 hover:to-violet-500 border-b-4 border-indigo-900 active:border-b-0 active:translate-y-1 text-white disabled:from-slate-800 disabled:to-slate-800 disabled:border-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed shadow-md transition-all cursor-pointer"
              >
                <Handshake className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Giao dịch</span>
              </button>
            </div>
          )}
        </div>

        <div
          className={
            isDesktop
              ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain touch-scroll custom-scrollbar p-2 space-y-1.5'
              : 'space-y-2.5'
          }
        >
          {game.turnOrder.map((pid, idx) => {
            const player = playersById.get(pid);
            if (!player) return null;
            const token = getTokenOption(player.tokenId);
            const isTurn = room.status === 'playing' && pid === activePlayer?.id;
            const isMe = pid === currentPlayerId;
            const ownedProps = Object.values(game.properties).filter(
              (prop) => prop.ownerId === player.id
            );

            // Gom sổ đỏ theo nhóm màu để hiển thị chấm màu gọn gàng (nhìn biết ngay ai sắp đủ bộ)
            const ownedColorGroups = COLOR_GROUP_ORDER.map((group) => {
              const allInGroup = getColorGroupTiles(group);
              const ownedInGroup = allInGroup.filter(
                (t) => game.properties[t.id]?.ownerId === player.id
              );
              return { group, allInGroup, ownedInGroup };
            }).filter((g) => g.ownedInGroup.length > 0);

            const ownedStations = ownedProps.filter(
              (p) => BOARD_TILES[p.tileId]?.type === 'station'
            );
            const ownedUtilities = ownedProps.filter(
              (p) => BOARD_TILES[p.tileId]?.type === 'utility'
            );

            return (
              <div
                key={player.id}
                data-testid={`player-wallet-${player.id}`}
                className={`${
                  isDesktop ? 'p-2 rounded-xl' : 'p-3 rounded-2xl'
                } border transition ${
                  player.isBankrupt
                    ? 'bg-slate-900/40 border-white/5 opacity-45'
                    : isTurn
                      ? 'bg-indigo-500/15 border-indigo-400/60 shadow-[0_0_20px_rgba(99,102,241,0.18)]'
                      : 'bg-slate-800/60 border-white/10 hover:border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="relative w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md border border-white/25"
                      style={{
                        backgroundColor: token.color,
                        boxShadow: isTurn
                          ? `0 0 14px ${token.color}99`
                          : `0 4px 10px ${token.color}40`,
                      }}
                    >
                      <TokenVectorIcon
                        tokenId={player.tokenId}
                        className="w-[18px] h-[18px] stroke-[2.2]"
                      />
                      <span className="absolute -top-1 -left-1 text-[9px] font-black font-mono-pin w-4 h-4 rounded-full bg-slate-950 text-slate-300 border border-white/20 flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {player.name}
                        </span>
                        {isMe && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-500/80 text-white">
                            Bạn
                          </span>
                        )}
                        {player.isBot && (
                          <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-violet-500/30 text-violet-200 border border-violet-400/30">
                            <Bot className="w-2.5 h-2.5" />
                            BOT
                          </span>
                        )}
                        {player.isHost && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                        {player.inJail && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-rose-500/25 text-rose-300 border border-rose-400/35">
                            Ở Tù
                          </span>
                        )}
                        {player.isBankrupt && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-slate-700 text-slate-300">
                            Phá sản
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        Ô #{player.position}: {BOARD_TILES[player.position]?.shortName}
                        {player.getOutOfJailCards > 0 &&
                          ` • ${player.getOutOfJailCards} thẻ Ra Tù`}
                      </div>
                    </div>
                  </div>

                  {/* Thanh tiền tệ font lớn tabular-nums */}
                  <div className="text-right shrink-0 relative">
                    {(() => {
                      const walletDelta = floatingByPlayer.get(player.id);
                      if (!walletDelta) return null;
                      return (
                        <span
                          key={walletDelta.id}
                          data-testid={`floating-money-wallet-${player.id}`}
                          aria-hidden="true"
                          className={`animate-money-float pointer-events-none absolute left-1/2 -top-2 z-30 whitespace-nowrap font-mono-pin text-xs font-black px-2 py-0.5 rounded-full border shadow-md ${
                            walletDelta.amount >= 0
                              ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                              : 'bg-rose-600 text-white border-rose-300'
                          }`}
                        >
                          {walletDelta.amount >= 0
                            ? `+${walletDelta.amount}tr`
                            : `${walletDelta.amount}tr`}
                        </span>
                      );
                    })()}
                    <div
                      className={`text-base font-black font-mono-pin tabular-nums leading-tight ${
                        player.money < 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {formatMoney(player.money, true)}
                    </div>
                    <div className="inline-flex items-center justify-end gap-1 text-[10px] font-semibold text-slate-400 mt-0.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          player.isBot
                            ? 'bg-violet-400'
                            : player.isConnected
                              ? 'bg-emerald-400'
                              : 'bg-amber-400 animate-pulse'
                        }`}
                      />
                      <span>
                        {ownedProps.length > 0
                          ? `${ownedProps.length} sổ đỏ`
                          : player.isBot
                            ? 'AI sẵn sàng'
                            : player.isConnected
                              ? 'Trực tuyến'
                              : 'Mất kết nối'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Chấm màu sổ đỏ theo nhóm màu (nhìn phát biết ai sắp đủ bộ) */}
                {ownedProps.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                    {ownedColorGroups.map(({ group, allInGroup, ownedInGroup }) => {
                      const meta = COLOR_GROUP_META[group];
                      const isFullSet = ownedInGroup.length === allInGroup.length;
                      return (
                        <div
                          key={group}
                          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg border ${
                            isFullSet
                              ? 'bg-white/10 border-white/30'
                              : 'bg-slate-950/50 border-white/10'
                          }`}
                          title={`Nhóm ${meta.name}: ${ownedInGroup.length}/${allInGroup.length}`}
                        >
                          {allInGroup.map((tile) => {
                            const prop = game.properties[tile.id];
                            const ownedByThis = prop?.ownerId === player.id;
                            if (!ownedByThis) {
                              return (
                                <span
                                  key={tile.id}
                                  className="w-2.5 h-2.5 rounded-[3px] border border-white/25 bg-white/5"
                                  title={`${tile.name} (Chưa sở hữu)`}
                                />
                              );
                            }
                            return (
                              <button
                                key={tile.id}
                                type="button"
                                onClick={() => handleSelectTile(tile.id)}
                                title={`${tile.name}${prop.houses > 0 ? ` (${prop.houses === 5 ? 'Khách sạn' : `${prop.houses} nhà`})` : ''}${prop.isMortgaged ? ' [THẾ CHẤP]' : ''}`}
                                className={`relative w-3 h-3 rounded-[3px] transition hover:scale-125 cursor-pointer ${
                                  prop.isMortgaged ? 'opacity-40 ring-1 ring-rose-400' : ''
                                }`}
                                style={{
                                  backgroundColor: meta.hex,
                                  boxShadow: isFullSet ? `0 0 6px ${meta.hex}aa` : undefined,
                                }}
                              >
                                {prop.houses > 0 && (
                                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-white text-[6px] font-black text-slate-950 flex items-center justify-center leading-none">
                                    {prop.houses === 5 ? 'H' : prop.houses}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}

                    {ownedStations.length > 0 && (
                      <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-slate-950/50 border border-white/10">
                        <Bus className="w-3 h-3 text-sky-300" />
                        {ownedStations.map((prop) => (
                          <button
                            key={prop.tileId}
                            type="button"
                            onClick={() => handleSelectTile(prop.tileId)}
                            title={BOARD_TILES[prop.tileId]?.name}
                            className={`w-2.5 h-2.5 rounded-full bg-sky-400 hover:scale-125 transition cursor-pointer ${
                              prop.isMortgaged ? 'opacity-35 ring-1 ring-rose-400' : ''
                            }`}
                          />
                        ))}
                      </div>
                    )}

                    {ownedUtilities.length > 0 && (
                      <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-slate-950/50 border border-white/10">
                        <Zap className="w-3 h-3 text-amber-400" />
                        {ownedUtilities.map((prop) => (
                          <button
                            key={prop.tileId}
                            type="button"
                            onClick={() => handleSelectTile(prop.tileId)}
                            title={BOARD_TILES[prop.tileId]?.name}
                            className={`w-2.5 h-2.5 rounded-full bg-amber-400 hover:scale-125 transition cursor-pointer ${
                              prop.isMortgaged ? 'opacity-35 ring-1 ring-rose-400' : ''
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Nút Chủ phòng cứu bàn trực tiếp trên thẻ người chơi bị mất kết nối giữa ván */}
                {room.status === 'playing' &&
                  me?.isHost &&
                  !player.isConnected &&
                  !player.isBot &&
                  !player.isHost &&
                  !player.isBankrupt && (
                    <div className="mt-2 pt-2 border-t border-amber-400/25 flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`player-convert-bot-${player.id}`}
                        onClick={() =>
                          actions.onConvertDisconnectedToBot(player.id)
                        }
                        className="flex-1 min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-extrabold text-violet-100 bg-violet-600/85 hover:bg-violet-500 border border-violet-300/30 inline-flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <Bot className="w-3.5 h-3.5 shrink-0" />
                        <span>Chuyển Bot AI</span>
                      </button>
                      {(isTurn ||
                        (game.turnPhase === 'AUCTION' &&
                          game.auction &&
                          !game.auction.passedPlayerIds.includes(player.id))) && (
                        <button
                          type="button"
                          data-testid={`player-skip-turn-${player.id}`}
                          onClick={() =>
                            actions.onSkipDisconnectedTurn(player.id)
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold text-slate-950 bg-amber-400 hover:bg-amber-300 inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0"
                        >
                          <SkipForward className="w-3.5 h-3.5 shrink-0" />
                          <span>Qua lượt</span>
                        </button>
                      )}
                    </div>
                  )}

                {/* Nút mời giao dịch nhanh cho từng đối thủ trên mobile */}
                {showQuickTradePerPlayer && !isMe && !player.isBankrupt && (
                  <div className="mt-2.5 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      disabled={!canOpenTrade}
                      onClick={() => openTradeWith(player.id)}
                      className="w-full min-h-[44px] rounded-xl text-xs font-bold text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 disabled:opacity-40 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Handshake className="w-4 h-4" />
                      Gửi đề nghị trao đổi với {player.name}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  const renderStatusBanners = (compact = false) => (
    <>
      {outgoingTrade && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border border-indigo-400/40 bg-indigo-950/85 backdrop-blur-md ${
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
              compact ? 'min-h-[30px] px-2.5 py-1' : 'min-h-[38px] px-3 py-1.5'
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
          className={`flex items-center gap-2 rounded-2xl border border-rose-400/45 bg-rose-950/85 backdrop-blur-md ${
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
        {/* Top Header Glassmorphism: 2 hàng thoáng gọn trên Mobile & Tablet (<1024px) chống đè chữ Trực tuyến / Ví bạn, 1 hàng 46px trên Desktop */}
        <header
          data-testid="game-topbar"
          className="shrink-0 bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 px-2 sm:px-3 py-1.5 lg:h-[46px] lg:px-3.5 lg:py-1 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2.5 gap-y-1.5"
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
            className="order-3 lg:order-2 w-full lg:w-auto lg:flex-1 min-w-0 flex flex-wrap items-center justify-between lg:justify-start gap-x-3 gap-y-1 pt-1.5 lg:pt-0 border-t border-white/10 lg:border-t-0"
          >
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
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
              <span
                data-testid="topbar-connection-status"
                className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap ${
                  isConnected ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {isConnected ? (
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                )}
                <span className="hidden sm:inline">
                  {isConnected ? 'Trực tuyến' : 'Kết nối lại...'}
                </span>
              </span>
              <span className="hidden 2xl:inline text-[11px] text-slate-400 truncate">
                • Bấm từng ô đất để xem Sổ Đỏ
              </span>
            </div>

            {me && (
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
            )}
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
                className={`min-h-[38px] sm:min-h-[40px] lg:min-h-[30px] px-2 sm:px-3 rounded-[10px] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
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
                className={`min-h-[38px] sm:min-h-[40px] lg:min-h-[30px] px-2 sm:px-3 rounded-[10px] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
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
        {(outgoingTrade || errorMessage) && (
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
                    isRolling={isRollingAnim || game.turnPhase === 'MOVING'}
                    phaseLabel={getPhaseLabel(game.turnPhase)}
                    onSelectTile={handleSelectTile}
                    onFallbackTo2D={() => handleSetViewMode('2d')}
                    renderActionPanel={renderActionPanel}
                  />
                </Suspense>
              </div>
            ) : (
            <div className="board-square-viewport board-modern-shell mx-auto rounded-2xl p-1 sm:p-1.5 flex">
              <div
                data-testid="monopoly-board-grid"
                className="board-modern-grid w-full h-full grid gap-[2px] sm:gap-[3px] p-[2px] sm:p-1 rounded-xl sm:rounded-2xl"
                style={{
                  gridTemplateColumns: '1.45fr repeat(9, minmax(0, 1fr)) 1.45fr',
                  gridTemplateRows: '1.45fr repeat(9, minmax(0, 1fr)) 1.45fr',
                }}
              >
                {BOARD_TILES.map((tile, idx) => {
                  const { row, col, side } = TILE_GRID_POSITIONS[idx];
                  const ownership = game.properties[tile.id];
                  const owner = ownership
                    ? playersById.get(ownership.ownerId)
                    : undefined;
                  const playersHere =
                    tokensByTile.get(tile.id) ?? EMPTY_TILE_TOKENS;
                  const tileRipple: TileLandingRipple | undefined =
                    landingRipple && landingRipple.tileId === tile.id
                      ? { id: landingRipple.id, color: landingRipple.color }
                      : undefined;

                  return (
                    <BoardTileCell
                      key={tile.id}
                      tile={tile}
                      row={row}
                      col={col}
                      side={side}
                      ownerColor={owner?.color}
                      ownerName={owner?.name}
                      houses={ownership?.houses ?? 0}
                      isMortgaged={Boolean(ownership?.isMortgaged)}
                      isHighlighted={highlightedTileId === tile.id}
                      activeTurnPlayerColor={
                        activePlayer && activeStandingTileId === tile.id
                          ? activePlayer.color
                          : undefined
                      }
                      playersHere={playersHere}
                      floatingDelta={floatingByTile.get(tile.id)}
                      landingRipple={tileRipple}
                      onSelectTile={handleSelectTile}
                    />
                  );
                })}

                {/* CENTER ARENA (9x9): Mặt bàn nỉ xanh board game + họa tiết chìm Trống Đồng + Xúc xắc 3D & Nút hành động */}
                <div
                  style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
                  className="board-modern-center relative rounded-lg sm:rounded-2xl p-2 sm:p-4 flex flex-col justify-between gap-2 text-slate-100 overflow-hidden min-h-0"
                >
                  {/* Khung viền mảnh sang trọng bên trong mặt bàn nỉ */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-1.5 sm:inset-2.5 rounded-md sm:rounded-xl border border-amber-200/[0.14] shadow-[inset_0_0_24px_rgba(16,185,129,0.08)] z-0"
                  />

                  {/* Họa tiết chìm Trống Đồng Ngọc Lũ + chữ CỜ TỶ PHÚ VIỆT NAM (độ mờ thấp 0.08, không rối mắt) */}
                  <div
                    aria-hidden="true"
                    data-testid="board-2d-watermark"
                    className="pointer-events-none select-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center px-4"
                  >
                    <svg
                      viewBox="0 0 240 240"
                      className="w-[74%] h-[74%] max-w-[340px] max-h-[340px] text-amber-200 opacity-[0.08]"
                      fill="none"
                    >
                      {/* Các vòng tròn đồng tâm đặc trưng mặt Trống Đồng */}
                      <circle cx="120" cy="120" r="112" stroke="currentColor" strokeWidth="1.4" />
                      <circle cx="120" cy="120" r="102" stroke="currentColor" strokeWidth="1.1" strokeDasharray="4 4" />
                      <circle cx="120" cy="120" r="88" stroke="currentColor" strokeWidth="1.5" />
                      <circle cx="120" cy="120" r="76" stroke="currentColor" strokeWidth="0.9" strokeDasharray="2 5" />
                      <circle cx="120" cy="120" r="56" stroke="currentColor" strokeWidth="1.3" />
                      <circle cx="120" cy="120" r="46" stroke="currentColor" strokeWidth="0.9" />
                      <circle cx="120" cy="120" r="16" stroke="currentColor" strokeWidth="1.4" />
                      <circle cx="120" cy="120" r="7" fill="currentColor" />
                      {/* Mặt trời 12 cánh ở tâm Trống Đồng */}
                      {Array.from({ length: 12 }).map((_, rayIdx) => {
                        const angle = rayIdx * 30;
                        return (
                          <g key={rayIdx} transform={`rotate(${angle} 120 120)`}>
                            <polygon points="120,76 116.5,103 123.5,103" fill="currentColor" />
                            <line
                              x1="120"
                              y1="14"
                              x2="120"
                              y2="24"
                              stroke="currentColor"
                              strokeWidth="1.2"
                            />
                            {/* Họa tiết cánh chim Lạc cách điệu trên vành ngoài */}
                            <path
                              d="M111 33 Q120 27 129 33 Q120 35 111 33 Z"
                              fill="currentColor"
                              opacity="0.85"
                            />
                          </g>
                        );
                      })}
                    </svg>
                    <div className="absolute border-y border-emerald-200/[0.14] py-1.5 sm:py-2.5 px-4 sm:px-8 -rotate-[10deg]">
                      <div className="text-base sm:text-3xl xl:text-4xl font-black tracking-[0.22em] text-emerald-100/[0.1] uppercase leading-none">
                        CỜ TỶ PHÚ
                      </div>
                      <div className="mt-1 sm:mt-1.5 text-[9px] sm:text-sm xl:text-base font-extrabold tracking-[0.38em] text-amber-200/[0.12] uppercase leading-none">
                        VIỆT NAM
                      </div>
                    </div>
                  </div>

                  {/* TẦNG TRÊN: Chồng bài Cơ Hội — Lượt hiện tại — Chồng bài Khí Vận */}
                  <div className="relative z-10 shrink-0 flex items-center justify-between gap-1.5 sm:gap-2">
                    <div
                      data-testid="deck-chance"
                      title={`Chồng bài Cơ Hội còn ${game.chanceDeck.length} thẻ`}
                      className={`shrink-0 inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border text-[10px] sm:text-xs font-extrabold transition ${
                        game.turnPhase === 'CARD_EFFECT' &&
                        game.activeCard?.card.deck === 'chance'
                          ? 'bg-amber-500/35 border-amber-300 text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
                          : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                      }`}
                    >
                      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden xl:inline">Cơ Hội</span>
                      <span className="font-mono-pin">{game.chanceDeck.length}</span>
                    </div>

                    <div className="min-w-0 flex-1 max-w-[260px] flex items-center justify-center gap-1.5 sm:gap-2 bg-slate-950/60 backdrop-blur-sm border border-emerald-300/20 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5 shadow-inner">
                      {activePlayer && (
                        <span
                          className="w-5 h-5 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-white border-2 border-white/90 shrink-0 shadow"
                          style={{
                            backgroundColor: activePlayer.color,
                            boxShadow: `0 0 10px ${activePlayer.color}80`,
                          }}
                        >
                          <TokenVectorIcon
                            tokenId={activePlayer.tokenId}
                            className="w-3 h-3 sm:w-3.5 sm:h-3.5"
                          />
                        </span>
                      )}
                      <div className="min-w-0 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] sm:text-xs font-extrabold text-white truncate">
                            {activePlayer?.name ?? '...'}
                          </span>
                          {activePlayer?.isBot && (
                            <span className="text-[8px] sm:text-[9px] font-extrabold uppercase px-1 py-0.5 rounded bg-violet-500/45 text-violet-100 shrink-0">
                              BOT
                            </span>
                          )}
                          {isMyTurn && (
                            <span className="text-[8px] sm:text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                              Lượt bạn
                            </span>
                          )}
                        </div>
                        <div className="text-[9px] sm:text-[10.5px] text-emerald-200/75 truncate leading-tight">
                          {getPhaseLabel(game.turnPhase)}
                        </div>
                      </div>
                    </div>

                    <div
                      data-testid="deck-chest"
                      title={`Chồng bài Khí Vận còn ${game.communityChestDeck.length} thẻ`}
                      className={`shrink-0 inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border text-[10px] sm:text-xs font-extrabold transition ${
                        game.turnPhase === 'CARD_EFFECT' &&
                        game.activeCard?.card.deck === 'community_chest'
                          ? 'bg-sky-500/35 border-sky-300 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.55)]'
                          : 'bg-sky-500/15 border-sky-400/35 text-sky-300'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden xl:inline">Khí Vận</span>
                      <span className="font-mono-pin">
                        {game.communityChestDeck.length}
                      </span>
                    </div>
                  </div>

                  {/* TẦNG GIỮA: Xúc xắc 3D cỡ lớn + Thông báo lượt + Nút hành động nổi khối 3D */}
                  <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5 sm:gap-4 w-full px-1 sm:px-3">
                    <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-2.5">
                      <DiceDisplay
                        lastDice={game.lastDice}
                        isRolling={isRollingAnim || game.turnPhase === 'MOVING'}
                        compact={false}
                      />
                      <p
                        data-testid="turn-status-message"
                        className="text-[10.5px] sm:text-xs xl:text-sm text-emerald-50/95 bg-slate-950/45 border border-emerald-300/15 rounded-full px-3 sm:px-4 py-1 text-center font-semibold line-clamp-2 max-w-md shadow-sm"
                      >
                        {game.statusMessage}
                      </p>
                    </div>

                    <div className="hidden sm:block w-full max-w-sm xl:max-w-md">
                      {renderActionPanel(false)}
                    </div>
                  </div>

                  {/* Gợi ý tinh tế dưới đáy mặt bàn */}
                  <div className="relative z-10 hidden sm:flex items-center justify-center shrink-0">
                    <span className="text-[10px] xl:text-[11px] font-medium text-emerald-200/50 tracking-wide">
                      Chạm vào bất kỳ ô nào trên bàn cờ để xem chi tiết Sổ Đỏ
                    </span>
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* Mobile Thumb-Friendly Action Dock (< sm) */}
            <div className="sm:hidden bg-slate-900/80 backdrop-blur-md rounded-2xl border border-white/10 p-3 shadow-2xl space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Lượt của <strong className="text-white">{activePlayer?.name}</strong>
                </span>
                <span className="font-semibold text-indigo-300">
                  {getPhaseLabel(game.turnPhase)}
                </span>
              </div>
              {renderActionPanel(true)}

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
              } lg:hidden bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 p-4 space-y-3`}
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
            {renderPlayersSection('mobile')}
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
            {(outgoingTrade || errorMessage) && renderStatusBanners(true)}

            {renderPlayersSection('desktop')}

            {/* Khung dưới dạng 2 Tab: Chat | Nhật ký */}
            <div className="flex-[0.9] min-h-[220px] min-w-0 bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 flex flex-col overflow-hidden">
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
        <div className="grid grid-cols-4 gap-1 max-w-lg mx-auto">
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
            <span>Giao dịch</span>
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
          onClose={() => setShowAssetManager(false)}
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
          onClose={() => {
            setShowTradeModal(false);
            setTradeModalPartnerId(null);
          }}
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
