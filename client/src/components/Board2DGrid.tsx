import {
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Gift, HelpCircle } from 'lucide-react';
import { BOARD_TILES, GAME_CONFIG } from '@shared/boardData';
import type {
  ActiveCardInfo,
  DiceRollResult,
  MoveInfo,
  Player,
  PlayerEmoteEvent,
  PropertyOwnershipState,
  TurnPhase,
} from '@shared/types';
import { soundEngine } from '../lib/sound';
import {
  BoardTileCell,
  EMPTY_TILE_TOKENS,
  getTileGridPosition,
  type TileFloatingDelta,
  type TileLandingRipple,
  type TileTokenItem,
} from './BoardTileCell';
import { DiceDisplay } from './DiceDisplay';
import { EmoteFloatingBubble } from './EmoteQuickBar';
import { TokenVectorIcon } from './TokenVectorIcon';
import { TurnTimerBadge } from './TurnTimerBadge';

// Tính sẵn vị trí lưới 11x11 cho 40 ô cờ một lần duy nhất ngoài vòng render
const TILE_GRID_POSITIONS = BOARD_TILES.map((tile) =>
  getTileGridPosition(tile.id)
);

const DONG_SON_RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;

/** Họa tiết chìm Trống Đồng tĩnh bọc React.memo để không bao giờ re-render */
const DongSonWatermark = memo(function DongSonWatermark() {
  return (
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
        <circle cx="120" cy="120" r="112" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="120" cy="120" r="102" stroke="currentColor" strokeWidth="1.1" strokeDasharray="4 4" />
        <circle cx="120" cy="120" r="88" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="120" cy="120" r="76" stroke="currentColor" strokeWidth="0.9" strokeDasharray="2 5" />
        <circle cx="120" cy="120" r="56" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="120" cy="120" r="46" stroke="currentColor" strokeWidth="0.9" />
        <circle cx="120" cy="120" r="16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="120" cy="120" r="7" fill="currentColor" />
        {DONG_SON_RAYS.map((angle) => (
          <g key={angle} transform={`rotate(${angle} 120 120)`}>
            <polygon points="120,76 116.5,103 123.5,103" fill="currentColor" />
            <line
              x1="120"
              y1="14"
              x2="120"
              y2="24"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <path
              d="M111 33 Q120 27 129 33 Q120 35 111 33 Z"
              fill="currentColor"
              opacity="0.85"
            />
          </g>
        ))}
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
  );
});

export interface Board2DGridProps {
  players: Player[];
  playersById: Map<string, Player>;
  properties: Record<number, PropertyOwnershipState>;
  activePlayer: Player | null;
  isMyTurn: boolean;
  turnPhase: TurnPhase;
  phaseLabel: string;
  statusMessage: string;
  lastDice: DiceRollResult | null;
  lastMove: MoveInfo | null;
  activeCard: ActiveCardInfo | null;
  chanceDeckCount: number;
  communityChestDeckCount: number;
  highlightedTileId: number | null;
  floatingByTile: Map<number, TileFloatingDelta>;
  activeEmotes: Record<string, PlayerEmoteEvent>;
  turnDeadlineAt?: number | null;
  turnTimerDurationMs?: number | null;
  clockSyncedAt?: number;
  smoothMode: boolean;
  onSelectTile: (tileId: number) => void;
  actionPanelNode: ReactNode;
}

/**
 * Bàn cờ 2D 40 ô độc lập bọc `React.memo`:
 * - Tự quản lý animation bước nhảy từng ô bằng `requestAnimationFrame` (thay cho `setInterval`)
 *   để việc di chuyển quân cờ không bao giờ kéo theo re-render Header, Danh sách Người chơi hay Chat.
 * - Khi bật `smoothMode`, nhảy gọn theo nhịp giảm frame để máy yếu vẫn mượt 60fps.
 */
export const Board2DGrid = memo(function Board2DGrid({
  players,
  playersById,
  properties,
  activePlayer,
  isMyTurn,
  turnPhase,
  phaseLabel,
  statusMessage,
  lastDice,
  lastMove,
  activeCard,
  chanceDeckCount,
  communityChestDeckCount,
  highlightedTileId,
  floatingByTile,
  activeEmotes,
  turnDeadlineAt,
  turnTimerDurationMs,
  clockSyncedAt,
  smoothMode,
  onSelectTile,
  actionPanelNode,
}: Board2DGridProps) {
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

  const playersRef = useRef(players);
  playersRef.current = players;
  const smoothModeRef = useRef(smoothMode);
  smoothModeRef.current = smoothMode;

  const lastMoveRef = useRef(lastMove);
  lastMoveRef.current = lastMove;
  const lastMoveId = lastMove?.moveId ?? null;
  const lastAnimatedMoveIdRef = useRef<string | null>(lastMoveId);

  // Vòng nhảy từng bước đồng bộ khung hình màn hình (rAF thay setInterval -> không giật khung hình)
  useEffect(() => {
    const move = lastMoveRef.current;
    if (!move || !lastMoveId || lastMoveId === lastAnimatedMoveIdRef.current) return;
    lastAnimatedMoveIdRef.current = lastMoveId;

    const totalSteps = Math.abs(move.steps);
    if (totalSteps === 0) {
      setAnimPosition(null);
      return;
    }

    const isSmooth = smoothModeRef.current;
    const direction = move.steps > 0 ? 1 : -1;
    const stepDelay = isSmooth
      ? Math.max(36, Math.min(72, Math.floor(360 / totalSteps)))
      : Math.max(46, Math.min(110, Math.floor(680 / totalSteps)));

    let currentStep = 0;
    let rafId = 0;
    let settleTimer: number | null = null;
    let rippleTimer: number | null = null;
    let lastStepTime = performance.now();

    setAnimPosition({ playerId: move.playerId, tileId: move.from, stepTick: 0 });

    const tick = (now: number) => {
      if (now - lastStepTime >= stepDelay) {
        const stepsToAdvance = Math.max(
          1,
          Math.min(totalSteps - currentStep, Math.floor((now - lastStepTime) / stepDelay))
        );
        currentStep += stepsToAdvance;
        lastStepTime = now;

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
          if (!smoothModeRef.current) {
            const mover = playersRef.current.find((p) => p.id === move.playerId);
            const rippleId = `${move.moveId}-land`;
            setLandingRipple({
              tileId: nextPos,
              id: rippleId,
              color: mover?.color ?? '#FCD34D',
            });
            rippleTimer = window.setTimeout(() => {
              setLandingRipple((curr) => (curr?.id === rippleId ? null : curr));
            }, 680);
          }
          settleTimer = window.setTimeout(() => setAnimPosition(null), 120);
          return;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (rippleTimer !== null) window.clearTimeout(rippleTimer);
      setAnimPosition(null);
    };
  }, [lastMoveId]);

  const tokensByTile = useMemo(() => {
    const map = new Map<number, TileTokenItem[]>();
    const turnPlayerId = activePlayer?.id ?? null;
    for (const p of players) {
      if (p.isBankrupt) continue;
      const isMoving = animPosition?.playerId === p.id;
      const tileId = isMoving ? animPosition.tileId : p.position;
      const pEmote = activeEmotes[p.id];
      const item: TileTokenItem = {
        id: p.id,
        tokenId: p.tokenId,
        color: p.color,
        isMoving,
        stepTick: isMoving ? animPosition.stepTick : 0,
        isTurnPlayer: p.id === turnPlayerId,
        emoteEventId: pEmote?.id,
        emoteId: pEmote?.emoteId,
      };
      const existing = map.get(tileId);
      if (existing) {
        existing.push(item);
      } else {
        map.set(tileId, [item]);
      }
    }
    return map;
  }, [players, animPosition, activePlayer?.id, activeEmotes]);

  const activeStandingTileId = activePlayer
    ? animPosition?.playerId === activePlayer.id
      ? animPosition.tileId
      : activePlayer.position
    : null;

  return (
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
          const ownership = properties[tile.id];
          const owner = ownership ? playersById.get(ownership.ownerId) : undefined;
          const playersHere = tokensByTile.get(tile.id) ?? EMPTY_TILE_TOKENS;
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
              onSelectTile={onSelectTile}
            />
          );
        })}

        {/* CENTER ARENA (9x9): Mặt bàn nỉ xanh + Trống Đồng chìm + Xúc xắc GPU độc lập */}
        <div
          style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
          className="board-modern-center relative rounded-lg sm:rounded-2xl p-2 sm:p-4 flex flex-col justify-between gap-2 text-slate-100 overflow-hidden min-h-0"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-1.5 sm:inset-2.5 rounded-md sm:rounded-xl border border-amber-200/[0.14] z-0"
          />

          <DongSonWatermark />

          {/* TẦNG TRÊN: Chồng bài Cơ Hội — Lượt hiện tại — Chồng bài Khí Vận */}
          <div className="relative z-10 shrink-0 flex items-center justify-between gap-1.5 sm:gap-2">
            <div
              data-testid="deck-chance"
              title={`Chồng bài Cơ Hội còn ${chanceDeckCount} thẻ`}
              className={`shrink-0 inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border text-[10px] sm:text-xs font-extrabold transition ${
                turnPhase === 'CARD_EFFECT' && activeCard?.card.deck === 'chance'
                  ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                  : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">Cơ Hội</span>
              <span className="font-mono-pin">{chanceDeckCount}</span>
            </div>

            <div className="min-w-0 flex-1 max-w-[320px] flex items-center justify-between gap-1.5 sm:gap-2 bg-slate-950/75 border border-emerald-300/20 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                {activePlayer && (
                  <span
                    className="relative w-5 h-5 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-white border-2 border-white/90 shrink-0"
                    style={{ backgroundColor: activePlayer.color }}
                  >
                    <EmoteFloatingBubble
                      emote={activeEmotes[activePlayer.id]}
                      size="sm"
                      positionClass="top-full mt-1.5 left-1/2"
                    />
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
                    {phaseLabel}
                  </div>
                </div>
              </div>

              <TurnTimerBadge
                deadlineAt={turnDeadlineAt}
                durationMs={turnTimerDurationMs}
                clockSyncedAt={clockSyncedAt}
                isMyTurn={isMyTurn}
                enableWarningTick
                compact
              />
            </div>

            <div
              data-testid="deck-chest"
              title={`Chồng bài Khí Vận còn ${communityChestDeckCount} thẻ`}
              className={`shrink-0 inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border text-[10px] sm:text-xs font-extrabold transition ${
                turnPhase === 'CARD_EFFECT' &&
                activeCard?.card.deck === 'community_chest'
                  ? 'bg-sky-500/35 border-sky-300 text-sky-100'
                  : 'bg-sky-500/15 border-sky-400/35 text-sky-300'
              }`}
            >
              <Gift className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">Khí Vận</span>
              <span className="font-mono-pin">{communityChestDeckCount}</span>
            </div>
          </div>

          {/* TẦNG GIỮA: Xúc xắc GPU độc lập + Thông báo lượt + Nút hành động */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5 sm:gap-4 w-full px-1 sm:px-3">
            <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-2.5">
              <DiceDisplay
                lastDice={lastDice}
                isRolling={turnPhase === 'MOVING'}
                compact={false}
                smoothMode={smoothMode}
                playSound
              />
              <p
                data-testid="turn-status-message"
                className="text-[10.5px] sm:text-xs xl:text-sm text-emerald-50/95 bg-slate-950/60 border border-emerald-300/15 rounded-full px-3 sm:px-4 py-1 text-center font-semibold line-clamp-2 max-w-md"
              >
                {statusMessage}
              </p>
            </div>

            <div className="hidden sm:block w-full max-w-sm xl:max-w-md">
              {actionPanelNode}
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
  );
});
