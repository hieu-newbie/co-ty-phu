import { memo, type CSSProperties } from 'react';
import { COLOR_GROUP_META, getTokenOption } from '@shared/boardData';
import type { BoardTile, PlayerTokenId } from '@shared/types';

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

function getNonCornerIcon(tile: BoardTile): string {
  switch (tile.type) {
    case 'station':
      return '🚌';
    case 'utility':
      return tile.utilityKind === 'electric' ? '⚡' : '💧';
    case 'chance':
      return '❓';
    case 'community_chest':
      return '🎁';
    case 'tax':
      return '💸';
    default:
      return '';
  }
}

/** Minh họa sắc nét cho 4 ô góc đặc trưng của bàn cờ Cờ Tỷ Phú */
function CornerArtwork({ tile }: { tile: BoardTile }) {
  if (tile.type === 'go') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-between py-[2px] sm:py-1 px-0.5 select-none">
        <span className="text-[4.5px] sm:text-[7px] xl:text-[8px] font-black uppercase tracking-wider text-emerald-900 bg-amber-300/90 border border-amber-500/70 rounded-full px-1 sm:px-1.5 py-[0.5px] leading-none shadow-sm">
          +200tr
        </span>
        <div className="flex flex-col items-center justify-center leading-none">
          <svg
            viewBox="0 0 40 24"
            className="w-6 h-3.5 sm:w-10 sm:h-6 drop-shadow-sm"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="goArrowGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#dc2626" />
                <stop offset="55%" stopColor="#ef4444" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            <path
              d="M36 12 H11 M17 5 L7 12 L17 19"
              fill="none"
              stroke="url(#goArrowGrad)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[6px] sm:text-[9px] xl:text-[10px] font-black tracking-tight text-rose-700 leading-none">
            BẮT ĐẦU
          </span>
        </div>
        <span className="text-[4px] sm:text-[6.5px] font-bold text-amber-800/90 leading-none">
          NHẬN LƯƠNG
        </span>
      </div>
    );
  }

  if (tile.type === 'jail') {
    return (
      <div className="w-full h-full relative flex flex-col justify-end items-start p-[1.5px] sm:p-1 select-none">
        {/* Khu vực song sắt Nhà Tù góc trên-phải */}
        <div className="absolute top-[2px] right-[2px] sm:top-1 sm:right-1 w-[66%] h-[66%] rounded-[3px] sm:rounded-md bg-gradient-to-br from-orange-500 via-amber-600 to-rose-700 border border-amber-900/60 shadow-inner flex flex-col items-center justify-center overflow-hidden">
          <svg
            viewBox="0 0 36 36"
            className="absolute inset-0 w-full h-full opacity-45"
            aria-hidden="true"
          >
            <line x1="9" y1="0" x2="9" y2="36" stroke="#1e293b" strokeWidth="2.4" />
            <line x1="18" y1="0" x2="18" y2="36" stroke="#1e293b" strokeWidth="2.4" />
            <line x1="27" y1="0" x2="27" y2="36" stroke="#1e293b" strokeWidth="2.4" />
          </svg>
          <span className="relative z-10 text-[9px] sm:text-base leading-none drop-shadow">
            ⛓️
          </span>
          <span className="relative z-10 text-[4.5px] sm:text-[7px] font-black text-white tracking-tight leading-none mt-[1px] drop-shadow">
            NHÀ TÙ
          </span>
        </div>
        {/* Lối đi Thăm Tù ở viền dưới-trái */}
        <span className="text-[4.5px] sm:text-[7px] font-black uppercase text-slate-700 tracking-tight leading-none pl-[1px] pb-[1px]">
          THĂM TÙ
        </span>
      </div>
    );
  }

  if (tile.type === 'free_parking') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-[1px] sm:gap-1 p-0.5 select-none">
        <div className="w-4 h-4 sm:w-8 sm:h-8 rounded-md sm:rounded-xl bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-700 border border-amber-300/90 shadow-md flex items-center justify-center">
          <span className="text-[9px] sm:text-base font-black text-white leading-none drop-shadow">
            P
          </span>
        </div>
        <span className="text-[5.5px] sm:text-[8.5px] xl:text-[9px] font-black text-blue-950 leading-none">
          ĐỖ XE
        </span>
        <span className="text-[4px] sm:text-[6.5px] font-bold uppercase text-emerald-700 leading-none">
          MIỄN PHÍ
        </span>
      </div>
    );
  }

  // go_to_jail
  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-[1px] sm:gap-1 p-0.5 select-none">
      <div className="w-4 h-4 sm:w-8 sm:h-8 rounded-md sm:rounded-xl bg-gradient-to-br from-rose-600 via-red-700 to-slate-900 border border-sky-300/90 shadow-md flex items-center justify-center">
        <span className="text-[9px] sm:text-base leading-none">🚓</span>
      </div>
      <span className="text-[5.5px] sm:text-[8.5px] xl:text-[9px] font-black text-rose-800 leading-none">
        VÀO TÙ
      </span>
      <span className="text-[4px] sm:text-[6.5px] font-bold uppercase text-slate-600 leading-none">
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
  ownerIcon?: string;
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
    prev.ownerIcon === next.ownerIcon &&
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
  ownerIcon,
  houses,
  isMortgaged,
  isHighlighted,
  playersHere,
  floatingDelta,
  landingRipple,
  onSelectTile,
}: BoardTileCellProps) {
  const isCorner = side === 'corner';
  const colorHex =
    tile.type === 'property' ? COLOR_GROUP_META[tile.colorGroup].hex : null;

  const priceLabel =
    tile.type === 'property' || tile.type === 'station' || tile.type === 'utility'
      ? `${tile.price}tr`
      : tile.type === 'tax'
        ? `-${tile.taxAmount}tr`
        : null;

  const tileIcon = isCorner ? '' : getNonCornerIcon(tile);
  const isVerticalBar = side === 'left' || side === 'right';

  const barPositionClass =
    side === 'bottom'
      ? 'top-0 inset-x-0 h-[6px] sm:h-[11px] xl:h-[13px] flex-row rounded-b-[2px]'
      : side === 'top'
        ? 'bottom-0 inset-x-0 h-[6px] sm:h-[11px] xl:h-[13px] flex-row rounded-t-[2px]'
        : side === 'left'
          ? 'right-0 inset-y-0 w-[6px] sm:w-[11px] xl:w-[13px] flex-col rounded-l-[2px]'
          : 'left-0 inset-y-0 w-[6px] sm:w-[11px] xl:w-[13px] flex-col rounded-r-[2px]';

  const contentPaddingClass = colorHex
    ? side === 'bottom'
      ? 'pt-[7px] sm:pt-[12px] xl:pt-[14px]'
      : side === 'top'
        ? 'pb-[7px] sm:pb-[12px] xl:pb-[14px]'
        : side === 'left'
          ? 'pr-[7px] sm:pr-[12px] xl:pr-[14px]'
          : 'pl-[7px] sm:pl-[12px] xl:pl-[14px]'
    : '';

  // Vị trí huy hiệu chủ sở hữu ở góc thoáng (tránh đè lên dải màu nhóm đất)
  const ownerBadgeCornerClass =
    side === 'top'
      ? 'top-[1px] right-[1px] sm:top-[2px] sm:right-[2px]'
      : side === 'left'
        ? 'top-[1px] left-[1px] sm:top-[2px] sm:left-[2px]'
        : side === 'right'
          ? 'top-[1px] right-[1px] sm:top-[2px] sm:right-[2px]'
          : 'bottom-[1px] right-[1px] sm:bottom-[2px] sm:right-[2px]';

  // Viền sáng Neon theo màu chủ sở hữu (Owner Glow)
  const ownerGlowStyle: CSSProperties = {
    gridRow: row,
    gridColumn: col,
    ...(ownerColor
      ? {
          borderColor: ownerColor,
          boxShadow: isMortgaged
            ? `inset 0 0 0 1.5px ${ownerColor}aa`
            : `inset 0 0 0 1.5px ${ownerColor}, inset 0 0 10px ${ownerColor}38, 0 0 10px ${ownerColor}66`,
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
      style={ownerGlowStyle}
      className={`relative flex flex-col justify-between items-center overflow-visible rounded-[4px] sm:rounded-[6px] border text-center transition-transform duration-150 hover:z-30 hover:scale-[1.06] hover:shadow-xl cursor-pointer ${
        isCorner
          ? 'tile-corner-parchment'
          : isMortgaged
            ? 'bg-[#d8d3c8] border-rose-500/80'
            : 'tile-cream-paper'
      } ${isHighlighted ? 'ring-2 ring-amber-300 shadow-[0_0_16px_rgba(252,211,77,0.8)]' : ''} ${
        hasHighZ ? 'z-20' : ownerColor ? 'z-[5]' : 'z-0'
      }`}
      title={`#${tile.id} ${tile.name}${ownerName ? ` (Chủ: ${ownerName})` : ''}${isMortgaged ? ' [ĐÃ THẾ CHẤP]' : ''}`}
    >
      {/* Lớp cắt trong bo góc cho dải màu, nền sáng nhẹ và băng rôn thế chấp */}
      <div className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none">
        {/* Ánh sáng hắt nhẹ màu chủ sở hữu dọc viền ô */}
        {ownerColor && !isMortgaged && (
          <div
            className="absolute inset-0 opacity-[0.11]"
            style={{
              background: `radial-gradient(circle at 50% 50%, ${ownerColor}, transparent 75%)`,
            }}
          />
        )}

        {/* Dải màu nhóm đất + Nhà xanh / Khách sạn đỏ ánh kim */}
        {colorHex && (
          <div
            className={`absolute ${barPositionClass} flex items-center justify-center gap-[1px] sm:gap-[2px] px-[1px] shadow-sm`}
            style={{
              backgroundColor: colorHex,
              boxShadow:
                'inset 0 1px 1px rgba(255,255,255,0.45), 0 1px 2px rgba(0,0,0,0.28)',
            }}
          >
            {houses === 5 ? (
              <span
                data-testid={`hotel-${tile.id}`}
                className="w-2 h-2 sm:w-3 sm:h-3 xl:w-3.5 xl:h-3.5 rounded-[2px] bg-gradient-to-br from-rose-500 to-red-700 border border-amber-200 shadow-[0_0_6px_rgba(244,63,94,0.85)] flex items-center justify-center text-[5px] sm:text-[7.5px] xl:text-[8.5px] font-black text-white leading-none"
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
                  } rounded-[1.5px] bg-gradient-to-b from-emerald-300 to-emerald-600 border border-white/95 shadow-[0_1px_2px_rgba(0,0,0,0.45)]`}
                  title={`${houses} nhà`}
                />
              ))
            ) : null}
          </div>
        )}

        {/* Huy hiệu chủ sở hữu phát sáng ở góc ô */}
        {ownerColor && (
          <span
            data-testid={`owner-badge-${tile.id}`}
            className={`absolute ${ownerBadgeCornerClass} w-2.5 h-2.5 sm:w-4 sm:h-4 rounded-full border border-white flex items-center justify-center text-[5px] sm:text-[8px] leading-none z-10`}
            style={{
              backgroundColor: ownerColor,
              boxShadow: `0 0 6px ${ownerColor}, 0 1px 2px rgba(0,0,0,0.4)`,
            }}
          >
            <span className="hidden sm:inline">{ownerIcon ?? ''}</span>
          </span>
        )}

        {/* Trạng thái Thế Chấp: lớp phủ tối nhẹ + băng rôn chéo "THẾ CHẤP" */}
        {isMortgaged && (
          <div
            data-testid={`mortgaged-badge-${tile.id}`}
            className="absolute inset-0 bg-slate-900/30 z-20 flex items-center justify-center"
          >
            <span className="w-[145%] text-center -rotate-[22deg] bg-gradient-to-r from-rose-700 via-red-600 to-rose-700 text-amber-100 border-y border-amber-200/80 text-[4.5px] sm:text-[7px] xl:text-[7.5px] font-black uppercase tracking-wider py-[1px] sm:py-[2px] shadow-md">
              THẾ CHẤP
            </span>
          </div>
        )}
      </div>

      {/* Nội dung chính của ô đất hoặc 4 ô góc minh họa */}
      {isCorner ? (
        <div className="relative z-10 w-full h-full">
          <CornerArtwork tile={tile} />
        </div>
      ) : (
        <div
          className={`relative z-10 w-full h-full flex flex-col items-center justify-between px-[1.5px] py-[1px] sm:px-0.5 sm:py-[2px] ${contentPaddingClass} ${
            isMortgaged ? 'opacity-65 grayscale-[35%]' : ''
          }`}
        >
          <div className="flex-1 flex flex-col items-center justify-center w-full min-h-0">
            {tileIcon && (
              <span className="text-[8.5px] sm:text-[13px] xl:text-[15px] leading-none mb-[1px] drop-shadow-sm">
                {tileIcon}
              </span>
            )}
            <span className="text-[5.2px] sm:text-[7.5px] xl:text-[8.5px] font-extrabold text-slate-900 leading-[1.06] tracking-[-0.02em] break-words w-full">
              {tile.shortName}
            </span>
          </div>

          {priceLabel && (
            <span
              className={`text-[4.8px] sm:text-[7px] xl:text-[8px] font-extrabold leading-none pb-[0.5px] font-mono-pin ${
                tile.type === 'tax' ? 'text-rose-700' : 'text-emerald-900'
              }`}
            >
              {priceLabel}
            </span>
          )}
        </div>
      )}

      {/* Vòng sóng ánh sáng lan khi quân cờ đáp xuống ô đích */}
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

      {/* Quân cờ nổi khối 3D của người chơi đang đứng trên ô */}
      {playersHere.length > 0 && (
        <div className="absolute inset-0 flex flex-wrap items-center justify-center content-center gap-[1px] sm:gap-0.5 p-[1px] pointer-events-none z-20">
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
                className={`token-piece token-pedestal-3d will-change-transform w-3.5 h-3.5 sm:w-5 sm:h-5 xl:w-6 xl:h-6 rounded-full flex items-center justify-center text-[8px] sm:text-[11px] xl:text-[13px] border border-white/95 sm:border-[1.5px] ${
                  p.isMoving ? 'animate-token-hop' : ''
                } ${p.isTurnPlayer ? 'token-active-glow' : ''}`}
                style={tokenStyle}
              >
                {token.icon}
              </span>
            );
          })}
        </div>
      )}

      {/* Chữ số tiền bay nổi (+200tr xanh lá / -100tr đỏ) ngay tại ô người chơi */}
      {floatingDelta && (
        <span
          key={floatingDelta.id}
          data-testid={`floating-money-tile-${tile.id}`}
          aria-hidden="true"
          className={`animate-money-float pointer-events-none absolute left-1/2 top-0 z-40 whitespace-nowrap font-mono-pin text-[10px] sm:text-sm font-black px-1.5 py-0.5 rounded-full border shadow-lg ${
            floatingDelta.amount >= 0
              ? 'bg-emerald-950/95 text-emerald-300 border-emerald-400/80 shadow-emerald-500/40'
              : 'bg-rose-950/95 text-rose-300 border-rose-400/80 shadow-rose-500/40'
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
