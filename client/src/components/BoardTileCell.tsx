import { memo, type CSSProperties } from 'react';
import {
  ArrowBigLeft,
  Bus,
  CircleParking,
  Droplets,
  Gift,
  HelpCircle,
  Lock,
  Receipt,
  Siren,
  Zap,
} from 'lucide-react';
import { getTokenOption } from '@shared/boardData';
import type { BoardTile, PlayerTokenId, PropertyColorGroup } from '@shared/types';
import { TokenVectorIcon } from './TokenVectorIcon';

export type BoardSide = 'corner' | 'bottom' | 'left' | 'top' | 'right';

export interface TileTokenItem {
  id: string;
  tokenId: PlayerTokenId;
  color: string;
  isMoving: boolean;
  stepTick: number;
  isTurnPlayer: boolean;
}

export interface TileFloatingDelta {
  id: string;
  amount: number;
}

export interface TileLandingRipple {
  id: string;
  color: string;
}

export const EMPTY_TILE_TOKENS: readonly TileTokenItem[] = Object.freeze([]);

// Dải màu gradient rực rỡ độ tương phản cao trên nền tối #1E293B
const COLOR_GROUP_GRADIENT: Record<PropertyColorGroup, string> = {
  brown: 'linear-gradient(135deg, #d97706 0%, #92400e 100%)',
  light_blue: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
  pink: 'linear-gradient(135deg, #f472b6 0%, #db2777 100%)',
  orange: 'linear-gradient(135deg, #fb923c 0%, #ea580c 100%)',
  red: 'linear-gradient(135deg, #f87171 0%, #dc2626 100%)',
  yellow: 'linear-gradient(135deg, #facc15 0%, #ca8a04 100%)',
  green: 'linear-gradient(135deg, #34d399 0%, #059669 100%)',
  dark_blue: 'linear-gradient(135deg, #60a5fa 0%, #2563eb 100%)',
};

export function getTileGridPosition(tileId: number): {
  row: number;
  col: number;
  side: BoardSide;
} {
  if (tileId === 0) return { row: 11, col: 11, side: 'corner' };
  if (tileId > 0 && tileId < 10) return { row: 11, col: 11 - tileId, side: 'bottom' };
  if (tileId === 10) return { row: 11, col: 1, side: 'corner' };
  if (tileId > 10 && tileId < 20) return { row: 11 - (tileId - 10), col: 1, side: 'left' };
  if (tileId === 20) return { row: 1, col: 1, side: 'corner' };
  if (tileId > 20 && tileId < 30) return { row: 1, col: tileId - 20 + 1, side: 'top' };
  if (tileId === 30) return { row: 1, col: 11, side: 'corner' };
  return { row: tileId - 30 + 1, col: 11, side: 'right' };
}

/** Biểu tượng vector sắc nét thay thế hoàn toàn Emoji hệ điều hành trên ô thường */
function NonCornerVectorIcon({ tile }: { tile: BoardTile }) {
  const iconCls = 'w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 xl:w-4 xl:h-4 shrink-0';
  switch (tile.type) {
    case 'station':
      return <Bus className={`${iconCls} text-sky-300`} />;
    case 'utility':
      return tile.utilityKind === 'electric' ? (
        <Zap className={`${iconCls} text-amber-400`} />
      ) : (
        <Droplets className={`${iconCls} text-cyan-400`} />
      );
    case 'chance':
      return <HelpCircle className={`${iconCls} text-amber-400`} />;
    case 'community_chest':
      return <Gift className={`${iconCls} text-sky-400`} />;
    case 'tax':
      return <Receipt className={`${iconCls} text-rose-400`} />;
    default:
      return null;
  }
}

/** 4 ô góc thiết kế vector sắc nét đồng bộ Modern Dark Mode */
function CornerVectorArtwork({ tile }: { tile: BoardTile }) {
  if (tile.type === 'go') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-between py-[2px] sm:py-1 px-0.5 select-none">
        <span className="text-[4.5px] sm:text-[7px] xl:text-[8px] font-extrabold font-mono-pin text-emerald-300 bg-emerald-500/20 border border-emerald-400/40 rounded-full px-1 sm:px-1.5 py-[0.5px] leading-none">
          +200tr
        </span>
        <div className="flex flex-col items-center justify-center gap-0.5 leading-none">
          <div className="w-4 h-4 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 shadow-[0_0_12px_rgba(16,185,129,0.5)] flex items-center justify-center text-slate-950">
            <ArrowBigLeft className="w-3 h-3 sm:w-[18px] sm:h-[18px] fill-current" />
          </div>
          <span className="text-[5.5px] sm:text-[8.5px] xl:text-[9.5px] font-black tracking-tight text-emerald-300 leading-none">
            BẮT ĐẦU
          </span>
        </div>
        <span className="text-[4px] sm:text-[6.5px] font-bold text-slate-400 leading-none">
          LƯƠNG
        </span>
      </div>
    );
  }

  if (tile.type === 'jail') {
    return (
      <div className="w-full h-full relative flex flex-col justify-end items-start p-[2px] sm:p-1 select-none">
        <div className="absolute top-[2px] right-[2px] sm:top-1 sm:right-1 w-[64%] h-[64%] rounded-[4px] sm:rounded-lg bg-gradient-to-br from-amber-500/30 to-orange-600/30 border border-amber-400/50 flex flex-col items-center justify-center gap-0.5 overflow-hidden">
          <Lock className="w-2.5 h-2.5 sm:w-4 sm:h-4 text-amber-300" />
          <span className="text-[4.5px] sm:text-[7px] font-black text-amber-200 leading-none">
            NHÀ TÙ
          </span>
        </div>
        <span className="text-[4.2px] sm:text-[6.5px] font-extrabold uppercase text-slate-400 tracking-tight leading-none">
          THĂM TÙ
        </span>
      </div>
    );
  }

  if (tile.type === 'free_parking') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-[2px] sm:gap-1 p-0.5 select-none">
        <div className="w-4 h-4 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-br from-sky-400 to-indigo-600 shadow-[0_0_12px_rgba(56,189,248,0.45)] flex items-center justify-center text-white">
          <CircleParking className="w-3 h-3 sm:w-[18px] sm:h-[18px]" />
        </div>
        <span className="text-[5.5px] sm:text-[8px] xl:text-[9px] font-black text-sky-300 leading-none">
          ĐỖ XE
        </span>
        <span className="text-[4px] sm:text-[6.5px] font-bold uppercase text-slate-400 leading-none">
          MIỄN PHÍ
        </span>
      </div>
    );
  }

  // go_to_jail
  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-[2px] sm:gap-1 p-0.5 select-none">
      <div className="w-4 h-4 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-br from-rose-500 to-red-700 shadow-[0_0_12px_rgba(244,63,94,0.5)] flex items-center justify-center text-white">
        <Siren className="w-3 h-3 sm:w-[18px] sm:h-[18px]" />
      </div>
      <span className="text-[5.5px] sm:text-[8px] xl:text-[9px] font-black text-rose-300 leading-none">
        VÀO TÙ
      </span>
      <span className="text-[4px] sm:text-[6.5px] font-bold uppercase text-slate-400 leading-none">
        ĐI THẲNG
      </span>
    </div>
  );
}

export interface BoardTileCellProps {
  tile: BoardTile;
  row: number;
  col: number;
  side: BoardSide;
  ownerColor?: string;
  ownerName?: string;
  houses: number;
  isMortgaged: boolean;
  isHighlighted: boolean;
  playersHere: readonly TileTokenItem[];
  floatingDelta?: TileFloatingDelta;
  landingRipple?: TileLandingRipple;
  onSelectTile: (tileId: number) => void;
}

function areTokenListsEqual(
  prev: readonly TileTokenItem[],
  next: readonly TileTokenItem[]
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.tokenId !== b.tokenId ||
      a.color !== b.color ||
      a.isMoving !== b.isMoving ||
      a.stepTick !== b.stepTick ||
      a.isTurnPlayer !== b.isTurnPlayer
    ) {
      return false;
    }
  }
  return true;
}

function areTilePropsEqual(
  prev: BoardTileCellProps,
  next: BoardTileCellProps
): boolean {
  return (
    prev.tile === next.tile &&
    prev.row === next.row &&
    prev.col === next.col &&
    prev.side === next.side &&
    prev.ownerColor === next.ownerColor &&
    prev.ownerName === next.ownerName &&
    prev.houses === next.houses &&
    prev.isMortgaged === next.isMortgaged &&
    prev.isHighlighted === next.isHighlighted &&
    prev.floatingDelta?.id === next.floatingDelta?.id &&
    prev.landingRipple?.id === next.landingRipple?.id &&
    prev.onSelectTile === next.onSelectTile &&
    areTokenListsEqual(prev.playersHere, next.playersHere)
  );
}

export const BoardTileCell = memo(function BoardTileCell({
  tile,
  row,
  col,
  side,
  ownerColor,
  ownerName,
  houses,
  isMortgaged,
  isHighlighted,
  playersHere,
  floatingDelta,
  landingRipple,
  onSelectTile,
}: BoardTileCellProps) {
  const isCorner = side === 'corner';
  const colorGradient =
    tile.type === 'property' ? COLOR_GROUP_GRADIENT[tile.colorGroup] : null;

  const priceLabel =
    tile.type === 'property' || tile.type === 'station' || tile.type === 'utility'
      ? `${tile.price}tr`
      : tile.type === 'tax'
        ? `-${tile.taxAmount}tr`
        : null;

  const isVerticalBar = side === 'left' || side === 'right';
  const hasTokens = playersHere.length > 0;

  const barPositionClass =
    side === 'bottom'
      ? 'top-0 inset-x-0 h-[6px] sm:h-[10px] xl:h-[12px] flex-row'
      : side === 'top'
        ? 'bottom-0 inset-x-0 h-[6px] sm:h-[10px] xl:h-[12px] flex-row'
        : side === 'left'
          ? 'right-0 inset-y-0 w-[6px] sm:w-[10px] xl:w-[12px] flex-col'
          : 'left-0 inset-y-0 w-[6px] sm:w-[10px] xl:w-[12px] flex-col';

  const contentPaddingClass = colorGradient
    ? side === 'bottom'
      ? 'pt-[7px] sm:pt-[11px] xl:pt-[13px]'
      : side === 'top'
        ? 'pb-[7px] sm:pb-[11px] xl:pb-[13px]'
        : side === 'left'
          ? 'pr-[7px] sm:pr-[11px] xl:pr-[13px]'
          : 'pl-[7px] sm:pl-[11px] xl:pl-[13px]'
    : '';

  // Dải viền chủ sở hữu nằm dọc mép ngoài ô (đối diện dải màu nhóm đất)
  const ownerAccentBarClass =
    side === 'top'
      ? 'top-0 inset-x-0 h-[2.5px] sm:h-[3px]'
      : side === 'left'
        ? 'left-0 inset-y-0 w-[2.5px] sm:w-[3px]'
        : side === 'right'
          ? 'right-0 inset-y-0 w-[2.5px] sm:w-[3px]'
          : 'bottom-0 inset-x-0 h-[2.5px] sm:h-[3px]';

  // Góc neo quân cờ gọn gàng: KHÔNG BAO GIỜ che tên địa danh ở giữa ô
  const tokenDockClass = isCorner
    ? tile.type === 'jail'
      ? 'top-[2px] left-[2px] flex-col items-start'
      : 'bottom-[2px] left-[2px] flex-row items-end'
    : side === 'top'
      ? 'top-[2px] right-[2px] flex-row-reverse items-start'
      : side === 'left'
        ? 'top-[2px] left-[2px] flex-row items-start'
        : side === 'right'
          ? 'top-[2px] right-[2px] flex-row-reverse items-start'
          : 'bottom-[2px] right-[2px] flex-row-reverse items-end';

  // Viền và nền mờ theo đúng màu chủ sở hữu
  const tileStyle: CSSProperties = {
    gridRow: row,
    gridColumn: col,
    ...(ownerColor
      ? {
          borderColor: `${ownerColor}cc`,
          boxShadow: isMortgaged
            ? `inset 0 0 0 1px ${ownerColor}88`
            : `inset 0 0 0 1px ${ownerColor}b5, 0 0 12px ${ownerColor}40`,
        }
      : {}),
  };

  const hasHighZ =
    isHighlighted || Boolean(floatingDelta) || Boolean(landingRipple);

  return (
    <button
      type="button"
      data-testid={`board-tile-${tile.id}`}
      onClick={() => onSelectTile(tile.id)}
      style={tileStyle}
      className={`relative flex flex-col justify-between items-center overflow-visible rounded-[4px] sm:rounded-[6px] border text-center transition-transform duration-150 hover:z-30 hover:scale-[1.06] hover:border-indigo-400/80 hover:shadow-xl cursor-pointer ${
        isCorner
          ? 'tile-corner-dark'
          : isMortgaged
            ? 'bg-slate-900/95 border-rose-500/70'
            : 'tile-dark-card'
      } ${
        isHighlighted
          ? 'ring-2 ring-indigo-400 shadow-[0_0_18px_rgba(129,140,248,0.75)]'
          : ''
      } ${hasHighZ ? 'z-20' : ownerColor ? 'z-[5]' : 'z-0'}`}
      title={`#${tile.id} ${tile.name}${ownerName ? ` (Chủ: ${ownerName})` : ''}${isMortgaged ? ' [ĐÃ THẾ CHẤP]' : ''}`}
    >
      {/* Lớp cắt trong bo góc cho nền mờ chủ sở hữu, dải màu nhóm & băng rôn thế chấp */}
      <div className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none">
        {/* Nền mờ phủ nhẹ theo màu chủ sở hữu để nhận diện cực rõ */}
        {ownerColor && !isMortgaged && (
          <>
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(180deg, ${ownerColor}26 0%, ${ownerColor}14 55%, ${ownerColor}38 100%)`,
              }}
            />
            <div
              data-testid={`owner-badge-${tile.id}`}
              className={`absolute ${ownerAccentBarClass}`}
              style={{
                backgroundColor: ownerColor,
                boxShadow: `0 0 8px ${ownerColor}`,
              }}
            />
          </>
        )}

        {/* Dải màu nhóm đất gradient rực rỡ + Nhà / Khách sạn */}
        {colorGradient && (
          <div
            className={`absolute ${barPositionClass} flex items-center justify-center gap-[1px] sm:gap-[2px] px-[1px]`}
            style={{ background: colorGradient }}
          >
            {houses === 5 ? (
              <span
                data-testid={`hotel-${tile.id}`}
                className="w-2 h-2 sm:w-3 sm:h-3 xl:w-3.5 xl:h-3.5 rounded-[2px] bg-rose-600 border border-white/95 shadow-[0_0_6px_rgba(244,63,94,0.9)] flex items-center justify-center text-[5px] sm:text-[7.5px] font-black text-white leading-none"
                title="Khách sạn"
              >
                H
              </span>
            ) : houses > 0 ? (
              Array.from({ length: houses }).map((_, idx) => (
                <span
                  key={idx}
                  data-testid={`house-${tile.id}-${idx + 1}`}
                  className={`${
                    isVerticalBar
                      ? 'w-1 h-1 sm:w-2 sm:h-1.5 xl:w-2.5 xl:h-2'
                      : 'w-1 h-1 sm:w-1.5 sm:h-2 xl:w-2 xl:h-2.5'
                  } rounded-[1.5px] bg-emerald-400 border border-white/95 shadow-sm`}
                  title={`${houses} nhà`}
                />
              ))
            ) : null}
          </div>
        )}

        {/* Trạng thái thế chấp: tối nhẹ + băng rôn chéo THẾ CHẤP */}
        {isMortgaged && (
          <div
            data-testid={`mortgaged-badge-${tile.id}`}
            className="absolute inset-0 bg-slate-950/55 z-20 flex items-center justify-center"
          >
            <span className="w-[145%] text-center -rotate-[22deg] bg-rose-600/95 text-white border-y border-rose-300/60 text-[4.5px] sm:text-[7px] font-black uppercase tracking-wider py-[1px] sm:py-[2px] shadow">
              THẾ CHẤP
            </span>
          </div>
        )}
      </div>

      {/* Nội dung ô đất hoặc 4 ô góc vector */}
      {isCorner ? (
        <div className="relative z-10 w-full h-full">
          <CornerVectorArtwork tile={tile} />
        </div>
      ) : (
        <div
          className={`relative z-10 w-full h-full flex flex-col items-center justify-between px-[2px] py-[1.5px] sm:px-1 sm:py-[2.5px] ${contentPaddingClass} ${
            isMortgaged ? 'opacity-50' : ''
          }`}
        >
          <div className="flex-1 flex flex-col items-center justify-center gap-[1px] sm:gap-[2px] w-full min-h-0">
            <NonCornerVectorIcon tile={tile} />
            <span className="text-[5.2px] sm:text-[7.5px] xl:text-[8.5px] font-bold text-slate-100 leading-[1.08] tracking-[-0.015em] break-words w-full">
              {tile.shortName}
            </span>
          </div>

          {priceLabel && (
            <span
              className={`text-[4.8px] sm:text-[7px] xl:text-[8px] font-extrabold leading-none font-mono-pin ${
                hasTokens && side === 'bottom' ? 'self-start pl-[1px]' : ''
              } ${
                tile.type === 'tax' ? 'text-rose-400' : 'text-emerald-300'
              }`}
            >
              {priceLabel}
            </span>
          )}
        </div>
      )}

      {/* Vòng sóng ánh sáng khi quân cờ đáp xuống ô đích */}
      {landingRipple && (
        <span
          key={landingRipple.id}
          aria-hidden="true"
          className="animate-token-ripple pointer-events-none absolute left-1/2 top-1/2 w-5 h-5 sm:w-9 sm:h-9 rounded-full border-2 z-20"
          style={{
            borderColor: landingRipple.color,
            boxShadow: `0 0 14px ${landingRipple.color}, inset 0 0 8px ${landingRipple.color}`,
          }}
        />
      )}

      {/* Quân cờ huy hiệu tròn nhỏ gọn đặt ở góc ô — TUYỆT ĐỐI không che tên đất & giá tiền */}
      {hasTokens && (
        <div
          className={`absolute ${tokenDockClass} flex flex-wrap gap-[1.5px] max-w-[92%] pointer-events-none z-20`}
        >
          {playersHere.map((p) => {
            const token = getTokenOption(p.tokenId);
            const hopKey = p.isMoving ? `${p.id}-hop-${p.stepTick}` : p.id;
            const tokenStyle = {
              backgroundColor: token.color,
              '--token-glow': token.color,
            } as CSSProperties;

            return (
              <span
                key={hopKey}
                data-testid={`token-${p.id}`}
                className={`token-piece token-pedestal-3d will-change-transform w-3 h-3 sm:w-[16px] sm:h-[16px] xl:w-[18px] xl:h-[18px] rounded-full flex items-center justify-center text-white border border-white/95 ${
                  p.isMoving ? 'animate-token-hop' : ''
                } ${p.isTurnPlayer ? 'token-active-glow' : ''}`}
                style={tokenStyle}
              >
                <TokenVectorIcon
                  tokenId={p.tokenId}
                  className="w-2 h-2 sm:w-2.5 sm:h-2.5 xl:w-3 xl:h-3 stroke-[2.5]"
                />
              </span>
            );
          })}
        </div>
      )}

      {/* Chữ số tiền bay nổi (+tr xanh ngọc / -tr đỏ hồng) */}
      {floatingDelta && (
        <span
          key={floatingDelta.id}
          data-testid={`floating-money-tile-${tile.id}`}
          aria-hidden="true"
          className={`animate-money-float pointer-events-none absolute left-1/2 top-0 z-40 whitespace-nowrap font-mono-pin text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-full border shadow-lg ${
            floatingDelta.amount >= 0
              ? 'bg-emerald-500/95 text-slate-950 border-emerald-200 shadow-emerald-500/40'
              : 'bg-rose-600/95 text-white border-rose-300 shadow-rose-500/40'
          }`}
        >
          {floatingDelta.amount >= 0
            ? `+${floatingDelta.amount}tr`
            : `${floatingDelta.amount}tr`}
        </span>
      )}
    </button>
  );
}, areTilePropsEqual);
