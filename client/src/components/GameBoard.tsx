import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  Coins,
  Crown,
  Dices,
  Flag,
  Gavel,
  Handshake,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageCircle,
  ScrollText,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  GAME_CONFIG,
  formatMoney,
  getTokenOption,
} from '@shared/boardData';
import type { GameRoom, Player, TurnPhase } from '@shared/types';
import {
  fireHotelConfetti,
  firePropertyBuyConfetti,
  fireVictoryConfetti,
} from '../lib/confetti';
import { soundEngine } from '../lib/sound';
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
import {
  TradeCreateModal,
  TradeIncomingModal,
  type TradeDraftPayload,
} from './TradeModal';
import { VictoryModal } from './VictoryModal';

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
}

type MobileNavTab = 'board' | 'assets' | 'trade' | 'social';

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
}: GameBoardProps) {
  const game = room.gameState!;
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
  const [showAssetManager, setShowAssetManager] = useState(false);
  const [tradeModalPartnerId, setTradeModalPartnerId] = useState<string | null>(null);
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);
  const [cardSheetDismissedId, setCardSheetDismissedId] = useState<string | null>(null);

  // Điều hướng Bottom Navigation 4 tab cho Mobile (< lg)
  const [mobileNav, setMobileNav] = useState<MobileNavTab>('board');
  const [mobileSocialSubTab, setMobileSocialSubTab] = useState<'log' | 'chat'>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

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

  // Theo dõi tin nhắn chat mới để hiện chấm đỏ trên tab "Nhật ký & Chat" ở mobile
  const lastSeenChatCountRef = useRef<number>(room.chatMessages.length);
  useEffect(() => {
    const currentLen = room.chatMessages.length;
    if (currentLen > lastSeenChatCountRef.current) {
      const added = room.chatMessages.slice(lastSeenChatCountRef.current);
      const newFromOthers = added.filter(
        (m) => m.type === 'user' && m.senderId !== currentPlayerId
      );
      if (newFromOthers.length > 0 && !(mobileNav === 'social' && mobileSocialSubTab === 'chat')) {
        setUnreadChatCount((prev) => prev + newFromOthers.length);
      }
    }
    lastSeenChatCountRef.current = currentLen;
  }, [room.chatMessages, currentPlayerId, mobileNav, mobileSocialSubTab]);

  // Xóa chấm đỏ khi mở tab Nhật ký -> Chat
  useEffect(() => {
    if (mobileNav === 'social' && mobileSocialSubTab === 'chat') {
      setUnreadChatCount(0);
    }
  }, [mobileNav, mobileSocialSubTab]);

  useEffect(() => {
    if (game.turnPhase !== 'DEBT_RESOLUTION') {
      setConfirmBankrupt(false);
    }
  }, [game.turnPhase]);

  // Hoạt ảnh bước nhảy từng ô + âm thanh bước đi Web Audio
  const lastAnimatedMoveIdRef = useRef<string | null>(game.lastMove?.moveId ?? null);
  useEffect(() => {
    const move = game.lastMove;
    if (!move || move.moveId === lastAnimatedMoveIdRef.current) return;
    lastAnimatedMoveIdRef.current = move.moveId;

    const totalSteps = Math.abs(move.steps);
    if (totalSteps === 0) {
      setAnimPosition(null);
      return;
    }

    const direction = move.steps > 0 ? 1 : -1;
    const stepDelay = Math.max(46, Math.min(88, Math.floor(600 / totalSteps)));
    let currentStep = 0;

    setAnimPosition({ playerId: move.playerId, tileId: move.from, stepTick: 0 });

    const interval = setInterval(() => {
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
      soundEngine.playStep(currentStep);

      if (currentStep >= totalSteps) {
        clearInterval(interval);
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
        setTimeout(() => setAnimPosition(null), 160);
      }
    }, stepDelay);

    return () => clearInterval(interval);
  }, [game.lastMove]);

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
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-emerald-950 bg-gradient-to-r from-emerald-300 to-teal-300 hover:from-emerald-200 hover:to-teal-200 shadow transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                    className="min-h-[44px] py-2 px-2.5 rounded-xl font-bold text-xs text-emerald-950 bg-amber-300 hover:bg-amber-200 transition inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    Bán nhà / Thế chấp
                  </button>
                  <button
                    type="button"
                    disabled={!canOpenTrade}
                    onClick={() => openTradeWith()}
                    className="min-h-[44px] py-2 px-2.5 rounded-xl font-bold text-xs text-white bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 transition inline-flex items-center justify-center gap-1 cursor-pointer"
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
                className={`w-full min-h-[44px] py-2 px-3 rounded-xl font-extrabold text-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  confirmBankrupt
                    ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                    : 'bg-rose-950/70 hover:bg-rose-900/90 text-rose-200 border border-rose-400/50'
                }`}
              >
                <Flag className="w-4 h-4" />
                {confirmBankrupt
                  ? 'Bấm lần nữa để XÁC NHẬN PHÁ SẢN'
                  : 'Tuyên bố Phá sản'}
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-center text-rose-100/80">
              Đang chờ <strong>{debtor?.name}</strong> xoay xở trả nợ hoặc tuyên bố phá sản...
            </p>
          )}
        </div>
      );
    }

    if (game.turnPhase === 'AUCTION' && game.auction) {
      const tile = BOARD_TILES[game.auction.tileId];
      return (
        <div className="rounded-2xl bg-amber-400/20 border border-amber-300/50 px-3 py-2.5 text-center text-xs sm:text-sm font-bold text-amber-100">
          🔨 Đang mở phiên đấu giá {tile?.name}...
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
            className={`rounded-2xl border-2 p-3 text-center space-y-2 shadow-[0_14px_34px_rgba(0,0,0,0.55)] ${
              isChance
                ? 'animate-card-fly-chance bg-gradient-to-br from-amber-500/35 via-orange-600/30 to-amber-950/85 border-[#FCD34D] shadow-amber-500/25'
                : 'animate-card-fly-chest bg-gradient-to-br from-sky-500/35 via-blue-700/30 to-slate-950/85 border-sky-300 shadow-sky-500/25'
            }`}
          >
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-black/35 border border-white/20 text-amber-100">
              <span>{isChance ? '❓' : '🎁'}</span>
              <span>{isChance ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận'}</span>
            </div>
            <div className="text-sm sm:text-base font-extrabold text-white leading-tight drop-shadow">
              {card.title}
            </div>
            <p className="text-xs text-white/95 leading-snug">{card.description}</p>

            {isMyTurn ? (
              <button
                type="button"
                disabled={!isConnected}
                onClick={actions.onResolveCard}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:from-amber-200 hover:to-yellow-300 text-emerald-950 shadow-md transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                Áp dụng thẻ bài
              </button>
            ) : (
              <div className="text-[11px] text-white/80 font-medium">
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
            ? '#334155'
            : '#0284C7';

      return (
        <div
          data-testid="decision-buy-panel"
          className="rounded-2xl bg-white/12 border border-emerald-300/35 p-3 space-y-2.5 animate-card-reveal"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-3.5 h-8 rounded-md shrink-0 border border-white/40"
                style={{ backgroundColor: colorHex }}
              />
              <div className="text-left min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                  {pendingBuyTile.name}
                </div>
                <div className="text-[11px] text-emerald-200/85">
                  Ô #{pendingBuyTile.id} • Giá mua:{' '}
                  <strong className="text-amber-300">
                    {formatMoney(game.pendingBuy.price)}
                  </strong>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTileId(pendingBuyTile.id)}
              className="shrink-0 min-h-[36px] text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            >
              Sổ Đỏ
            </button>
          </div>

          {isMyTurn ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="buy-property-btn"
                disabled={!isConnected || !canAffordPendingBuy}
                onClick={actions.onBuyProperty}
                className="min-h-[44px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm text-emerald-950 bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-200 hover:to-yellow-300 disabled:opacity-45 disabled:cursor-not-allowed shadow-md transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" />
                {canAffordPendingBuy
                  ? `Mua (${game.pendingBuy.price}tr)`
                  : 'Không đủ tiền'}
              </button>
              <button
                type="button"
                data-testid="auction-trigger-btn"
                disabled={!isConnected}
                onClick={actions.onSkipProperty}
                className="min-h-[44px] py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-amber-600/85 hover:bg-amber-500 border border-amber-300/40 transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Gavel className="w-4 h-4 shrink-0" />
                Không mua / Đấu giá
              </button>
            </div>
          ) : (
            <div className="text-xs text-emerald-100/80 text-center">
              Đang chờ <strong>{activePlayer?.name}</strong> quyết định mua hoặc đấu giá...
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
          className="rounded-2xl bg-rose-500/20 border border-rose-300/60 p-3 text-center space-y-2 animate-card-reveal"
        >
          <div className="text-xs sm:text-sm font-extrabold text-rose-100">
            💸 {payer?.name} trả{' '}
            <span className="text-amber-300">
              {formatMoney(game.lastRentPayment.amount)}
            </span>{' '}
            cho {owner?.name}
          </div>
          <div className="text-[11px] text-rose-100/85">
            {tile?.name} • {game.lastRentPayment.detail}
          </div>
          {isMyTurn && (
            <button
              type="button"
              disabled={!isConnected}
              onClick={actions.onEndTurn}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-white/20 hover:bg-white/30 text-white transition cursor-pointer"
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
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3 py-3 text-center text-xs sm:text-sm text-emerald-100/90">
            Đang chờ <strong>{activePlayer?.name}</strong> tung xúc xắc...
          </div>
        );
      }

      if (me?.inJail) {
        const canBail = me.money >= GAME_CONFIG.JAIL_BAIL_AMOUNT;
        const hasJailCard = me.getOutOfJailCards > 0;
        return (
          <div
            data-testid="jail-options-panel"
            className="rounded-2xl bg-rose-500/15 border border-rose-300/45 p-3 space-y-2"
          >
            <div className="text-xs font-extrabold text-rose-200 text-center">
              ⛓️ Bạn đang ở Nhà Tù (Lượt thử {me.jailTurns + 1}/3)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!isConnected}
                onClick={actions.onRollDice}
                className="min-h-[44px] py-2.5 px-2.5 rounded-xl font-bold text-xs bg-amber-400 hover:bg-amber-300 text-emerald-950 shadow transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Dices className="w-4 h-4 shrink-0" />
                Tung đôi ra tù
              </button>
              <button
                type="button"
                disabled={!isConnected || !canBail}
                onClick={actions.onPayJailBail}
                className="min-h-[44px] py-2.5 px-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-white shadow transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Coins className="w-4 h-4 shrink-0" />
                Nộp phạt 50tr
              </button>
              <button
                type="button"
                disabled={!isConnected || !hasJailCard}
                onClick={actions.onUseJailCard}
                className="min-h-[44px] py-2.5 px-2.5 rounded-xl font-bold text-xs bg-sky-500 hover:bg-sky-400 text-white shadow transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                Thẻ Ra Tù ({me.getOutOfJailCards})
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
          className="w-full min-h-[48px] py-3 px-5 rounded-2xl font-extrabold text-sm sm:text-base text-emerald-950 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:from-amber-200 hover:to-yellow-300 active:scale-[0.98] disabled:opacity-50 shadow-lg shadow-amber-950/35 transition inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Dices className="w-5 h-5" />
          Tung Xúc Xắc
        </button>
      );
    }

    if (game.turnPhase === 'MOVING') {
      return (
        <div className="rounded-2xl bg-emerald-500/20 border border-emerald-300/35 px-3 py-3 text-center text-xs sm:text-sm font-semibold text-emerald-100">
          🎲 {activePlayer?.name} đang di chuyển quân cờ...
        </div>
      );
    }

    return isMyTurn ? (
      <button
        type="button"
        data-testid="end-turn-btn"
        disabled={!isConnected}
        onClick={actions.onEndTurn}
        className={`w-full min-h-[48px] py-3 px-5 rounded-2xl font-extrabold text-sm sm:text-base shadow-lg transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
          game.hasExtraTurn && !me?.inJail
            ? 'bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-200 hover:to-yellow-300 text-emerald-950'
            : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white'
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
      <div className="rounded-2xl bg-white/10 border border-white/15 px-3 py-3 text-center text-xs sm:text-sm text-emerald-100/85">
        Đang chờ <strong>{activePlayer?.name}</strong> kết thúc lượt...
      </div>
    );
  };

  // Danh sách người chơi & tài sản (dùng cho cột phải desktop có cuộn nội bộ & Tab 3 mobile)
  const renderPlayersSection = (mode: 'desktop' | 'mobile') => {
    const isDesktop = mode === 'desktop';
    const showQuickTradePerPlayer = !isDesktop;

    return (
      <section
        className={
          isDesktop
            ? 'flex-[1.15] min-h-0 bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-white/20 flex flex-col overflow-hidden'
            : 'bg-white/95 backdrop-blur-md rounded-3xl shadow-xl border border-white/20 p-4 space-y-3'
        }
      >
        <div
          className={
            isDesktop
              ? 'shrink-0 px-3 py-2 border-b border-slate-200/80 bg-slate-50/75 space-y-2'
              : 'flex items-center justify-between gap-2'
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">
                Người chơi & Tài sản
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {Object.keys(game.properties).length}/28 ô đã có chủ • Chạm thẻ đất để xem Sổ Đỏ
              </p>
            </div>
            {!isDesktop && me && !me.isBankrupt && (
              <button
                type="button"
                disabled={!canOpenTrade}
                onClick={() => openTradeWith()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold bg-cyan-600 hover:bg-cyan-500 text-white disabled:bg-slate-200 disabled:text-slate-400 inline-flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
              >
                <Handshake className="w-4 h-4" />
                Tạo giao dịch
              </button>
            )}
          </div>

          {/* Nút thao tác Tài sản (Xây nhà/Thế chấp) & Giao dịch ngay trên đầu cột phải Desktop */}
          {isDesktop && me && !me.isBankrupt && room.status === 'playing' && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="open-assets-btn"
                onClick={() => setShowAssetManager(true)}
                className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Tài sản ({myOwnedCount})</span>
              </button>

              <button
                type="button"
                data-testid="open-trade-btn"
                disabled={!canOpenTrade}
                onClick={() => openTradeWith()}
                className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-cyan-600 hover:bg-cyan-500 text-white disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed shadow-sm transition cursor-pointer"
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
              ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain touch-scroll custom-scrollbar p-2.5 space-y-2'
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

            return (
              <div
                key={player.id}
                data-testid={`player-wallet-${player.id}`}
                className={`${
                  isDesktop ? 'p-2.5 rounded-xl' : 'p-3 rounded-2xl'
                } border-2 transition ${
                  player.isBankrupt
                    ? 'bg-slate-100 border-slate-200 opacity-55'
                    : isTurn
                      ? 'bg-amber-50/90 border-amber-400 shadow-sm'
                      : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-extrabold text-slate-400 w-4 shrink-0">
                      #{idx + 1}
                    </span>
                    <div
                      className={`${
                        isDesktop ? 'w-8 h-8 rounded-lg text-base' : 'w-9 h-9 rounded-xl text-lg'
                      } flex items-center justify-center shrink-0 shadow-sm`}
                      style={{
                        backgroundColor: token.bgSoft,
                        border: `2px solid ${token.color}`,
                      }}
                    >
                      {token.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {player.name}
                        </span>
                        {isMe && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                            Bạn
                          </span>
                        )}
                        {player.isBot && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-purple-600 text-white">
                            <Bot className="w-2.5 h-2.5" />
                            BOT
                          </span>
                        )}
                        {player.isHost && (
                          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        {player.inJail && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                            Ở Tù
                          </span>
                        )}
                        {player.isBankrupt && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-white">
                            Phá sản
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        Ô #{player.position}:{' '}
                        {BOARD_TILES[player.position]?.shortName}
                        {player.getOutOfJailCards > 0 &&
                          ` • 🎫 ${player.getOutOfJailCards} thẻ Ra Tù`}
                      </div>
                    </div>
                  </div>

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
                              ? 'bg-emerald-600 text-white border-emerald-300'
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
                      className={`text-sm font-extrabold font-mono-pin ${
                        player.money < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatMoney(player.money, true)}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${
                        player.isBot
                          ? 'text-purple-600'
                          : player.isConnected
                            ? 'text-emerald-600'
                            : 'text-amber-600'
                      }`}
                    >
                      {player.isBot
                        ? 'AI sẵn sàng'
                        : player.isConnected
                          ? 'Trực tuyến'
                          : 'Mất kết nối'}
                    </div>
                  </div>
                </div>

                {ownedProps.length > 0 && (
                  <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 flex flex-wrap gap-1">
                    {ownedProps.map((prop) => {
                      const tile = BOARD_TILES[prop.tileId];
                      if (!tile) return null;
                      const dotColor =
                        tile.type === 'property'
                          ? COLOR_GROUP_META[tile.colorGroup].hex
                          : tile.type === 'station'
                            ? '#334155'
                            : '#0284C7';
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          onClick={() => handleSelectTile(tile.id)}
                          className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border transition cursor-pointer ${
                            prop.isMortgaged
                              ? 'bg-rose-50 border-rose-300 text-rose-700 line-through'
                              : 'bg-white border-slate-200 hover:border-slate-400 text-slate-700'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span>{tile.shortName}</span>
                          {prop.houses === 5 && <span>🏨</span>}
                          {prop.houses > 0 && prop.houses < 5 && (
                            <span className="text-emerald-700 font-extrabold">
                              ×{prop.houses}🏠
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Nút mời giao dịch nhanh cho từng đối thủ trên mobile */}
                {showQuickTradePerPlayer && !isMe && !player.isBankrupt && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200/60">
                    <button
                      type="button"
                      disabled={!canOpenTrade}
                      onClick={() => openTradeWith(player.id)}
                      className="w-full min-h-[44px] rounded-xl text-xs font-bold text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 disabled:opacity-45 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
          className={`flex items-center justify-between gap-2 rounded-2xl border border-cyan-300 bg-cyan-50/95 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-xs sm:text-sm'
          } text-cyan-950 shadow shrink-0`}
        >
          <span className="font-semibold truncate">
            🤝 Đang chờ{' '}
            <strong>
              {playersById.get(outgoingTrade.toPlayerId)?.name ?? 'đối phương'}
            </strong>{' '}
            phản hồi giao dịch...
          </span>
          <button
            type="button"
            onClick={actions.onCancelTrade}
            className={`${
              compact ? 'min-h-[30px] px-2.5 py-1' : 'min-h-[38px] px-3 py-1.5'
            } inline-flex items-center gap-1 rounded-xl bg-white border border-cyan-300 hover:bg-cyan-100 text-cyan-900 font-bold text-xs cursor-pointer shrink-0`}
          >
            <X className="w-3.5 h-3.5" />
            Hủy
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50/95 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-xs sm:text-sm'
          } text-rose-800 shadow shrink-0`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span className="font-medium">{errorMessage}</span>
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-dvh desktop-viewport-shell flex flex-col pt-safe lg:pt-1.5 pb-20 pb-mobile-nav lg:pb-1.5 px-2 sm:px-3 lg:px-3 overflow-x-hidden touch-scroll">
      <div className="w-full max-w-[1600px] mx-auto flex-1 min-h-0 flex flex-col gap-2 sm:gap-2.5 lg:gap-1.5">
        {/* Top Header gọn (~46px trên Desktop) */}
        <header className="shrink-0 bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-white/20 px-3 py-1.5 lg:h-[46px] lg:px-3.5 lg:py-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <span className="font-mono-pin text-xs sm:text-sm font-extrabold tracking-widest px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-xl bg-amber-100 text-emerald-950 border border-amber-300 shrink-0">
              {room.code}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-xs sm:text-sm lg:text-base font-extrabold text-slate-900 truncate">
                  Cờ Tỷ Phú VN
                </h1>
                <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                  Lượt #{game.turnNumber}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                    isConnected ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {isConnected ? (
                    <Wifi className="w-3.5 h-3.5" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 animate-pulse" />
                  )}
                  <span className="hidden md:inline">
                    {isConnected ? 'Trực tuyến' : 'Kết nối lại...'}
                  </span>
                </span>
                <span className="hidden xl:inline text-[11px] text-slate-400 truncate">
                  • Bấm bất kỳ ô đất nào để xem Sổ Đỏ
                </span>
              </div>
              {me && (
                <div className="lg:hidden relative inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 font-mono-pin">
                  <span>
                    Ví bạn: {formatMoney(me.money, true)} • {myOwnedCount} sổ đỏ
                  </span>
                  {(() => {
                    const myDelta = floatingByPlayer.get(me.id);
                    if (!myDelta) return null;
                    return (
                      <span
                        key={myDelta.id}
                        aria-hidden="true"
                        className={`animate-money-float pointer-events-none absolute left-20 -top-2 z-30 whitespace-nowrap font-mono-pin text-[11px] font-black px-1.5 py-0.5 rounded-full border shadow ${
                          myDelta.amount >= 0
                            ? 'bg-emerald-600 text-white border-emerald-300'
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
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Nút Bật/Tắt Âm thanh Web Audio */}
            <button
              type="button"
              data-testid="sound-toggle-btn"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              title={soundEnabled ? 'Đang bật âm thanh (nhấn để tắt)' : 'Đang tắt âm thanh (nhấn để bật)'}
              className={`min-w-[44px] min-h-[44px] lg:min-w-[36px] lg:min-h-[34px] px-2.5 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                soundEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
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
              onClick={onLeaveRoom}
              aria-label="Rời phòng"
              className="min-w-[44px] min-h-[44px] lg:min-w-[36px] lg:min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Rời phòng</span>
            </button>
          </div>
        </header>

        {/* Mobile banners (Desktop sẽ hiển thị trong cột phải để không làm đẩy chiều cao bàn cờ) */}
        {(outgoingTrade || errorMessage) && (
          <div className="lg:hidden space-y-2">{renderStatusBanners(false)}</div>
        )}

        {/* MAIN LAYOUT: Desktop 2-col fit 100dvh / Mobile 4-Tab Views cuộn dọc tự nhiên */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:items-stretch lg:justify-center gap-2.5 sm:gap-3">
          {/* TAB 1 (Mobile) & CỘT TRÁI (Desktop): BÀN CỜ VUÔNG 11x11 */}
          <div
            className={`${
              mobileNav === 'board' ? 'flex' : 'hidden lg:flex'
            } flex-col lg:shrink-0 lg:items-center lg:justify-center gap-2.5`}
          >
            {/* Khung bàn cờ gỗ sồi cao cấp: hình vuông chuẩn min(62vw, calc(100dvh - 64px)) trên Desktop */}
            <div className="board-square-viewport board-oak-frame mx-auto rounded-2xl p-[5px] sm:p-2 flex">
              <div
                data-testid="monopoly-board-grid"
                className="board-inner-tray w-full h-full grid gap-[1.5px] sm:gap-[3px] p-[2.5px] sm:p-1 rounded-xl sm:rounded-2xl"
                style={{
                  gridTemplateColumns: '1.4fr repeat(9, minmax(0, 1fr)) 1.4fr',
                  gridTemplateRows: '1.4fr repeat(9, minmax(0, 1fr)) 1.4fr',
                }}
              >
                {BOARD_TILES.map((tile, idx) => {
                  const { row, col, side } = TILE_GRID_POSITIONS[idx];
                  const ownership = game.properties[tile.id];
                  const owner = ownership
                    ? playersById.get(ownership.ownerId)
                    : undefined;
                  const ownerIcon = owner
                    ? getTokenOption(owner.tokenId).icon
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
                      ownerIcon={ownerIcon}
                      houses={ownership?.houses ?? 0}
                      isMortgaged={Boolean(ownership?.isMortgaged)}
                      isHighlighted={highlightedTileId === tile.id}
                      playersHere={playersHere}
                      floatingDelta={floatingByTile.get(tile.id)}
                      landingRipple={tileRipple}
                      onSelectTile={handleSelectTile}
                    />
                  );
                })}

                {/* CENTER ARENA (9x9): Mặt nỉ xanh rêu thẫm #0B2822 + viền chỉ vàng #D4AF37 + 2 chồng bài đặt chéo */}
                <div
                  style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
                  className="board-felt-center rounded-lg sm:rounded-2xl p-1.5 sm:p-3 flex flex-col justify-between gap-1 sm:gap-1.5 text-white overflow-hidden relative min-h-0"
                >
                  {/* Hoa văn góc chỉ vàng ánh kim */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 left-1.5 w-3.5 h-3.5 border-t-2 border-l-2 border-[#D4AF37]/75 rounded-tl-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 right-1.5 w-3.5 h-3.5 border-t-2 border-r-2 border-[#D4AF37]/75 rounded-tr-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1.5 left-1.5 w-3.5 h-3.5 border-b-2 border-l-2 border-[#D4AF37]/75 rounded-bl-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1.5 right-1.5 w-3.5 h-3.5 border-b-2 border-r-2 border-[#D4AF37]/75 rounded-br-sm"
                  />

                  {/* Turn Header Banner */}
                  <div className="relative z-10 shrink-0 flex items-center justify-between gap-1.5 bg-[#061814]/80 border border-[#D4AF37]/40 rounded-xl sm:rounded-2xl px-2 py-1 sm:px-3 sm:py-1.5 shadow-md">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      {activePlayer && (
                        <span
                          className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center text-xs sm:text-base border border-amber-200/70 shrink-0 shadow-md"
                          style={{
                            backgroundColor: activePlayer.color,
                            boxShadow: `0 0 10px ${activePlayer.color}80`,
                          }}
                        >
                          {getTokenOption(activePlayer.tokenId).icon}
                        </span>
                      )}
                      <div className="min-w-0 text-left">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] sm:text-xs xl:text-sm font-extrabold text-amber-50 truncate">
                            {activePlayer?.name ?? '...'}
                          </span>
                          {activePlayer?.isBot && (
                            <span className="text-[8px] sm:text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-purple-500 text-white shrink-0">
                              BOT
                            </span>
                          )}
                          {isMyTurn && (
                            <span className="text-[8px] sm:text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-300 to-yellow-400 text-emerald-950 shrink-0 shadow-sm">
                              Lượt bạn
                            </span>
                          )}
                        </div>
                        <div className="text-[9px] sm:text-[11px] text-amber-200/80 truncate">
                          {getPhaseLabel(game.turnPhase)}
                        </div>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] xl:text-[11px] font-bold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 border border-[#D4AF37]/45">
                        Cờ Tỷ Phú VN
                      </span>
                    </div>
                  </div>

                  {/* Khu vực giữa: 2 chồng bài đặt chéo + Xúc xắc 3D + Hành động */}
                  <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-1.5 sm:gap-2 py-0.5 overflow-visible">
                    {/* Chồng bài CƠ HỘI đặt chéo góc trái (Desktop & Tablet) */}
                    <div
                      data-testid="deck-chance"
                      aria-label={`Chồng bài Cơ Hội còn ${game.chanceDeck.length} thẻ`}
                      className={`hidden sm:flex flex-col items-center justify-between deck-stack-chance absolute left-2 xl:left-3 top-1.5 xl:top-2.5 w-[64px] h-[86px] xl:w-[78px] xl:h-[104px] rounded-xl p-1.5 -rotate-[14deg] select-none pointer-events-none transition-transform duration-300 ${
                        game.turnPhase === 'CARD_EFFECT' &&
                        game.activeCard?.card.deck === 'chance'
                          ? 'scale-110 ring-2 ring-amber-200'
                          : ''
                      }`}
                    >
                      <div className="w-full h-full rounded-lg border border-amber-200/75 flex flex-col items-center justify-between py-1 px-0.5 bg-black/10">
                        <span className="text-[7px] xl:text-[8px] font-black uppercase tracking-widest text-amber-100 leading-none">
                          CƠ HỘI
                        </span>
                        <span className="text-2xl xl:text-3xl font-black text-amber-50 leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">
                          ?
                        </span>
                        <span className="text-[8px] xl:text-[9px] font-mono-pin font-extrabold px-1.5 py-[1px] rounded-full bg-amber-950/70 text-amber-200 leading-none">
                          {game.chanceDeck.length} thẻ
                        </span>
                      </div>
                    </div>

                    {/* Chồng bài KHÍ VẬN đặt chéo góc phải (Desktop & Tablet) */}
                    <div
                      data-testid="deck-chest"
                      aria-label={`Chồng bài Khí Vận còn ${game.communityChestDeck.length} thẻ`}
                      className={`hidden sm:flex flex-col items-center justify-between deck-stack-chest absolute right-2 xl:right-3 top-1.5 xl:top-2.5 w-[64px] h-[86px] xl:w-[78px] xl:h-[104px] rounded-xl p-1.5 rotate-[14deg] select-none pointer-events-none transition-transform duration-300 ${
                        game.turnPhase === 'CARD_EFFECT' &&
                        game.activeCard?.card.deck === 'community_chest'
                          ? 'scale-110 ring-2 ring-sky-200'
                          : ''
                      }`}
                    >
                      <div className="w-full h-full rounded-lg border border-sky-200/75 flex flex-col items-center justify-between py-1 px-0.5 bg-black/10">
                        <span className="text-[7px] xl:text-[8px] font-black uppercase tracking-widest text-sky-50 leading-none">
                          KHÍ VẬN
                        </span>
                        <svg
                          viewBox="0 0 36 30"
                          className="w-7 h-6 xl:w-8 xl:h-7 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
                          aria-hidden="true"
                        >
                          <rect
                            x="4"
                            y="11"
                            width="28"
                            height="15"
                            rx="2.5"
                            fill="#f59e0b"
                            stroke="#fef08a"
                            strokeWidth="2"
                          />
                          <path
                            d="M4 12 C4 5, 32 5, 32 12 Z"
                            fill="#fbbf24"
                            stroke="#fef08a"
                            strokeWidth="2"
                          />
                          <rect x="15" y="12" width="6" height="6" rx="1" fill="#fef08a" />
                          <circle cx="18" cy="15" r="1.4" fill="#78350f" />
                        </svg>
                        <span className="text-[8px] xl:text-[9px] font-mono-pin font-extrabold px-1.5 py-[1px] rounded-full bg-sky-950/75 text-sky-100 leading-none">
                          {game.communityChestDeck.length} thẻ
                        </span>
                      </div>
                    </div>

                    {/* 2 chồng bài mini đặt chéo góc dưới cho màn hình điện thoại (< sm) */}
                    <div
                      aria-hidden="true"
                      className="sm:hidden deck-stack-chance absolute left-1.5 bottom-1 w-10 h-[50px] rounded-lg p-[2px] -rotate-[14deg] pointer-events-none opacity-90"
                    >
                      <div className="w-full h-full rounded-[5px] border border-amber-200/70 flex flex-col items-center justify-center bg-black/10">
                        <span className="text-[5.5px] font-black text-amber-100 leading-none">
                          CƠ HỘI
                        </span>
                        <span className="text-sm font-black text-white leading-none my-0.5">
                          ?
                        </span>
                        <span className="text-[6px] font-mono-pin font-bold text-amber-100 leading-none">
                          {game.chanceDeck.length}
                        </span>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="sm:hidden deck-stack-chest absolute right-1.5 bottom-1 w-10 h-[50px] rounded-lg p-[2px] rotate-[14deg] pointer-events-none opacity-90"
                    >
                      <div className="w-full h-full rounded-[5px] border border-sky-200/70 flex flex-col items-center justify-center bg-black/10">
                        <span className="text-[5.5px] font-black text-sky-50 leading-none">
                          KHÍ VẬN
                        </span>
                        <span className="text-xs leading-none my-0.5">🎁</span>
                        <span className="text-[6px] font-mono-pin font-bold text-sky-100 leading-none">
                          {game.communityChestDeck.length}
                        </span>
                      </div>
                    </div>

                    {/* Xúc xắc 3D + Thông báo lượt + Nút hành động */}
                    <div className="relative z-20 flex flex-col items-center justify-center gap-1 sm:gap-1.5 w-full max-w-[330px] xl:max-w-[390px] px-1">
                      <DiceDisplay
                        lastDice={game.lastDice}
                        isRolling={isRollingAnim || game.turnPhase === 'MOVING'}
                        compact={false}
                      />

                      <p
                        data-testid="turn-status-message"
                        className="text-[10px] sm:text-xs text-amber-100/95 text-center font-medium line-clamp-2 px-2 drop-shadow-sm"
                      >
                        {game.statusMessage}
                      </p>

                      <div className="hidden sm:block w-full">
                        {renderActionPanel(false)}
                      </div>
                    </div>
                  </div>

                  {/* Desktop Center Game Log (giữ gọn ở nửa dưới vùng trung tâm) */}
                  <div className="relative z-10 hidden sm:block shrink-0">
                    <GameLogPanel
                      logs={game.logs}
                      variant="center"
                      heightClass="h-[88px] xl:h-[118px]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile Thumb-Friendly Action Dock (< sm) */}
            <div className="sm:hidden bg-[#071f1a]/95 backdrop-blur-md rounded-2xl border border-[#D4AF37]/40 p-3 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs text-emerald-200">
                <span>
                  Lượt của <strong className="text-white">{activePlayer?.name}</strong>
                </span>
                <span className="font-semibold text-amber-300">
                  {getPhaseLabel(game.turnPhase)}
                </span>
              </div>
              {renderActionPanel(true)}

              {/* Dòng tóm tắt sự kiện mới nhất ngay trên Tab Bàn cờ */}
              {latestLog && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNav('social');
                    setMobileSocialSubTab('log');
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-black/25 border border-emerald-400/20 px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-emerald-100/90 cursor-pointer"
                >
                  <span className="truncate">
                    📜 {latestLog.text}
                  </span>
                  <span className="shrink-0 text-[10px] font-bold text-amber-300">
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
              } lg:hidden bg-white/95 backdrop-blur-md rounded-3xl shadow-xl border border-white/20 p-4 space-y-3`}
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-emerald-600" />
                    Tài sản của tôi
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Số dư:{' '}
                    <strong
                      className={
                        me.money < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }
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
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-emerald-950/80 border border-emerald-500/30">
              <button
                type="button"
                onClick={() => setMobileSocialSubTab('log')}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mobileSocialSubTab === 'log'
                    ? 'bg-white text-emerald-950 shadow'
                    : 'text-emerald-100/85'
                }`}
              >
                <ScrollText className="w-4 h-4" />
                Lịch sử ({game.logs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSocialSubTab('chat');
                  setUnreadChatCount(0);
                }}
                className={`relative min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mobileSocialSubTab === 'chat'
                    ? 'bg-white text-emerald-950 shadow'
                    : 'text-emerald-100/85'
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

          {/* CỘT PHẢI (Desktop lg+): Người chơi & Tài sản (cuộn độc lập) + Chat gọn gàng (cuộn độc lập) */}
          <aside className="hidden lg:flex lg:flex-col flex-1 min-w-[320px] max-w-[520px] min-h-0 gap-2">
            {(outgoingTrade || errorMessage) && renderStatusBanners(true)}

            {renderPlayersSection('desktop')}

            <div className="flex-[0.85] min-h-[210px] min-w-0 flex flex-col">
              <LobbyChat
                messages={room.chatMessages}
                currentPlayerId={currentPlayerId}
                disabled={!isConnected}
                onSendMessage={onSendChat}
                title="Chat trong ván"
                compact
                fillHeight
              />
            </div>
          </aside>
        </div>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (4 Khu vực, chiều cao >= 56px, nút >= 44px) */}
      <nav
        data-testid="mobile-bottom-nav"
        aria-label="Điều hướng chính trên điện thoại"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-emerald-950/95 backdrop-blur-lg border-t border-emerald-500/35 px-2 pt-1.5 pb-safe shadow-2xl"
      >
        <div className="grid grid-cols-4 gap-1 max-w-lg mx-auto">
          <button
            type="button"
            data-testid="nav-tab-board"
            onClick={() => setMobileNav('board')}
            className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              mobileNav === 'board'
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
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
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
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
                    ? 'bg-emerald-950 text-amber-300'
                    : 'bg-emerald-500 text-white'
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
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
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
                ? 'bg-amber-400 text-emerald-950 shadow'
                : 'text-emerald-100/80 hover:bg-white/10'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
            <span>Nhật ký</span>
            {unreadChatCount > 0 && (
              <span
                data-testid="unread-chat-dot"
                aria-label={`${unreadChatCount} tin nhắn mới`}
                className="absolute top-1.5 right-3 w-3 h-3 rounded-full bg-rose-500 ring-2 ring-emerald-950"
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
              className={`w-full rounded-t-3xl shadow-2xl border-t-2 p-5 pb-safe space-y-4 animate-sheet-up ${
                game.activeCard.card.deck === 'chance'
                  ? 'bg-gradient-to-b from-amber-50 to-white border-amber-400'
                  : 'bg-gradient-to-b from-sky-50 to-white border-sky-400'
              }`}
            >
              <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto" />
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full ${
                    game.activeCard.card.deck === 'chance'
                      ? 'bg-amber-400 text-emerald-950'
                      : 'bg-sky-600 text-white'
                  }`}
                >
                  <span>
                    {game.activeCard.card.deck === 'chance' ? '❓' : '🎁'}
                  </span>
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
                  className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 rounded-full hover:bg-slate-200/70 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-extrabold text-slate-900 leading-tight">
                  {game.activeCard.card.title}
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {game.activeCard.card.description}
                </p>
              </div>

              {isMyTurn ? (
                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={actions.onResolveCard}
                  className="w-full min-h-[48px] py-3 px-4 rounded-2xl font-extrabold text-sm text-emerald-950 bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-200 hover:to-yellow-300 shadow-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-5 h-5" />
                  Áp dụng thẻ bài
                </button>
              ) : (
                <div className="rounded-xl bg-slate-100 py-3 px-4 text-center text-xs font-semibold text-slate-600">
                  Đang chờ <strong>{activePlayer?.name}</strong> áp dụng thẻ...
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
