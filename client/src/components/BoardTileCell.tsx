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
import { getEmoteOption, getTokenOption } from '@shared/boardData';
import type {
  BoardTile,
  EmoteId,
  PlayerTokenId,
  PropertyColorGroup,
} from '@shared/types';
import { TokenVectorIcon } from './TokenVectorIcon';

export type BoardSide = 'corner' | 'bottom' | 'left' | 'top' | 'right';

export interface TileTokenItem {
  id: string;
  tokenId: PlayerTokenId;
  color: string;
  isMoving: boolean;
  stepTick: number;
  isTurnPlayer: boolean;
  emoteEventId?: string;
  emoteId?: EmoteId;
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

// Dải màu nhóm đất chuẩn Monopoly rực rỡ, tương phản cao trên nền thẻ sáng #F8FAFC
const COLOR_GROUP_GRADIENT: Record<PropertyColorGroup, string> = {
  brown: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
  light_blue: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
  pink: 'linear-gradient(135deg, #f472b6 0%, #db2777 100%)',
  orange: 'linear-gradient(135deg, #fb923c 0%, #ea580c 100%)',
  red: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
  yellow: 'linear-gradient(135deg, #facc15 0%, #eab308 100%)',
  green: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
  dark_blue: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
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

/** Biểu tượng vector sắc nét đậm màu trên nền thẻ sáng #F8FAFC */
function NonCornerVectorIcon({ tile }: { tile: BoardTile }) {
  const iconCls = 'w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 xl:w-4 xl:h-4 shrink-0 stroke-[2.3]';
  switch (tile.type) {
    case 'station':
      return <Bus className={`${iconCls} text-slate-700`} />;
    case 'utility':
      return tile.utilityKind === 'electric' ? (
        <Zap className={`${iconCls} text-amber-600`} />
      ) : (
        <Droplets className={`${iconCls} text-sky-600`} />
      );
    case 'chance':
      return <HelpCircle className={`${iconCls} text-orange-600`} />;
    case 'community_chest':
      return <Gift className={`${iconCls} text-blue-600`} />;
    case 'tax':
      return <Receipt className={`${iconCls} text-rose-600`} />;
    default:
      return null;
  }
}

/**
 * Khối nhà cấp 1–4 và Khách sạn (cấp 5) sắc nét cho chế độ 2D:
 * - Nhà cấp 1–4: Nhà phố mái ngói xanh ngọc, thân trắng sáng, cửa sổ vàng phát sáng nhẹ, chiều cao tăng nhẹ theo cấp.
 * - Khách sạn (cấp 5): Tòa tháp cao tầng màu đỏ son–vàng đồng có ngôi sao & chữ H nổi bật.
 * - Viền chân đế mang đúng màu quân cờ của chủ sở hữu để nhận diện ngay lập tức.
 */
function Building2DStrip({
  tileId,
  houses,
  ownerColor,
  isVerticalBar,
}: {
  tileId: number;
  houses: number;
  ownerColor?: string;
  isVerticalBar: boolean;
}) {
  if (houses <= 0) return null;

  const accentColor = ownerColor ?? '#10b981';

  if (houses === 5) {
    return (
      <div
        data-testid={`hotel-${tileId}`}
        title="Khách sạn (Cấp 5)"
        className="relative flex items-center justify-center rounded-[3px] px-[2px] sm:px-1 py-[0.5px] bg-gradient-to-b from-amber-300 via-rose-600 to-red-800 border border-amber-200/95"
        style={{
          boxShadow: `0 0 0 1.5px ${accentColor}, 0 0 8px ${accentColor}cc, 0 1px 6px rgba(15,23,42,0.7)`,
        }}
      >
        <svg
          viewBox="0 0 22 18"
          className="w-3 h-2.5 sm:w-4 sm:h-3.5 xl:w-[18px] xl:h-[15px] drop-shadow-sm"
          aria-hidden="true"
        >
          {/* Ngôi sao vàng trên nóc khách sạn */}
          <path
            d="M11 0.5 L12.2 3 L15 3.3 L12.9 5 L13.5 7.6 L11 6.2 L8.5 7.6 L9.1 5 L7 3.3 L9.8 3 Z"
            fill="#fde047"
          />
          {/* Thân tháp khách sạn */}
          <rect x="4" y="6.2" width="14" height="10.2" rx="1.2" fill="#be123c" stroke="#fde68a" strokeWidth="0.9" />
          {/* Cửa sổ vàng phát sáng */}
          <rect x="6" y="8" width="2.2" height="2" rx="0.4" fill="#fef08a" />
          <rect x="9.9" y="8" width="2.2" height="2" rx="0.4" fill="#fef08a" />
          <rect x="13.8" y="8" width="2.2" height="2" rx="0.4" fill="#fef08a" />
          <rect x="6" y="11.2" width="2.2" height="2" rx="0.4" fill="#fef08a" />
          <rect x="13.8" y="11.2" width="2.2" height="2" rx="0.4" fill="#fef08a" />
          {/* Chữ H giữa sảnh */}
          <text
            x="11"
            y="14.9"
            textAnchor="middle"
            fontSize="5.6"
            fontWeight="900"
            fill="#ffffff"
          >
            H
          </text>
          {/* Chân đế theo màu chủ sở hữu */}
          <rect x="2.5" y="16" width="17" height="1.8" rx="0.8" fill={accentColor} />
        </svg>
      </div>
    );
  }

  // Nhà cấp 1..4: chiều cao & độ đầy tăng dần theo cấp độ
  const tierScale = 0.88 + houses * 0.05;
  return (
    <div
      className={`flex ${isVerticalBar ? 'flex-col' : 'flex-row'} items-center justify-center gap-[1px] sm:gap-[1.5px]`}
      title={`Nhà cấp ${houses} (${houses} căn)`}
    >
      {Array.from({ length: houses }).map((_, idx) => (
        <span
          key={idx}
          data-testid={`house-${tileId}-${idx + 1}`}
          className="inline-flex items-center justify-center rounded-[2px] bg-slate-950/65 p-[0.5px]"
          style={{
            boxShadow: `0 0 0 1px ${accentColor}, 0 0 5px ${accentColor}aa`,
            transform: `scale(${tierScale.toFixed(2)})`,
          }}
        >
          <svg
            viewBox="0 0 14 14"
            className="w-[7px] h-[7px] sm:w-[10px] sm:h-[10px] xl:w-[11.5px] xl:h-[11.5px]"
            aria-hidden="true"
          >
            {/* Mái ngói xanh ngọc nổi bật */}
            <polygon points="7,1 13,6 1,6" fill="#10b981" stroke="#ecfdf5" strokeWidth="0.7" />
            {/* Thân nhà sáng sắc nét */}
            <rect x="2.4" y="6" width="9.2" height="6.2" rx="0.8" fill="#f8fafc" />
            {/* Cửa sổ vàng phát sáng nhẹ */}
            <rect x="4" y="7.5" width="2.2" height="2.2" rx="0.4" fill="#facc15" />
            <rect x="7.8" y="7.5" width="2.2" height="2.2" rx="0.4" fill="#facc15" />
            {/* Chân đế màu chủ sở hữu */}
            <rect x="1.5" y="12" width="11" height="1.6" rx="0.6" fill={accentColor} />
          </svg>
        </span>
      ))}
    </div>
  );
}

/** 4 ô góc chuẩn Monopoly cỡ lớn (1.45fr) sắc nét trên nền thẻ sáng */
function CornerVectorArtwork({ tile }: { tile: BoardTile }) {
  if (tile.type === 'go') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-between py-[3px] sm:py-1.5 px-1 select-none">
        <span className="text-[5px] sm:text-[8px] xl:text-[9px] font-black font-mono-pin text-emerald-800 bg-emerald-100 border border-emerald-400/80 rounded-full px-1 sm:px-2 py-[0.5px] leading-tight shadow-sm">
          +200tr
        </span>
        <div className="w-4 h-4 sm:w-7 sm:h-7 xl:w-8 xl:h-8 rounded-lg sm:rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 border-b-2 border-emerald-800 shadow-md flex items-center justify-center text-white">
          <ArrowBigLeft className="w-3 h-3 sm:w-4 sm:h-4 fill-current" />
        </div>
        <span className="text-[5.5px] sm:text-[9px] xl:text-[10px] font-black tracking-tight text-slate-900 leading-none">
          BẮT ĐẦU
        </span>
      </div>
    );
  }

  if (tile.type === 'jail') {
    return (
      <div className="w-full h-full relative flex flex-col justify-end items-start p-[3px] sm:p-1.5 select-none">
        <div className="absolute top-[2px] right-[2px] sm:top-1 sm:right-1 w-[66%] h-[66%] rounded-[5px] sm:rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 border border-orange-800/70 shadow-inner flex flex-col items-center justify-center gap-0.5 overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(90deg, #0f172a 0px, #0f172a 1.5px, transparent 1.5px, transparent 7px)',
            }}
          />
          <Lock className="relative z-10 w-2.5 h-2.5 sm:w-4 sm:h-4 xl:w-5 xl:h-5 text-white drop-shadow" />
          <span className="relative z-10 text-[4.5px] sm:text-[7.5px] xl:text-[8.5px] font-black text-white leading-none drop-shadow-sm">
            NHÀ TÙ
          </span>
        </div>
        <span className="text-[4.5px] sm:text-[7px] xl:text-[8px] font-black uppercase text-slate-600 tracking-tight leading-none">
          THĂM TÙ
        </span>
      </div>
    );
  }

  if (tile.type === 'free_parking') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-[2px] sm:gap-1 p-1 select-none">
        <div className="w-4 h-4 sm:w-8 sm:h-8 xl:w-9 xl:h-9 rounded-lg sm:rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 border-b-2 border-blue-800 shadow-md flex items-center justify-center text-white">
          <CircleParking className="w-3 h-3 sm:w-5 sm:h-5" />
        </div>
        <span className="text-[5.5px] sm:text-[9px] xl:text-[10px] font-black text-slate-900 leading-none">
          ĐỖ XE
        </span>
        <span className="text-[4.5px] sm:text-[7px] xl:text-[8px] font-extrabold uppercase text-sky-700 leading-none">
          MIỄN PHÍ
        </span>
      </div>
    );
  }

  // go_to_jail
  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-[2px] sm:gap-1 p-1 select-none">
      <div className="w-4 h-4 sm:w-8 sm:h-8 xl:w-9 xl:h-9 rounded-lg sm:rounded-xl bg-gradient-to-br from-rose-500 to-red-600 border-b-2 border-red-800 shadow-md flex items-center justify-center text-white">
        <Siren className="w-3 h-3 sm:w-5 sm:h-5" />
      </div>
      <span className="text-[5.5px] sm:text-[9px] xl:text-[10px] font-black text-rose-700 leading-none">
        VÀO TÙ
      </span>
      <span className="text-[4.5px] sm:text-[7px] xl:text-[8px] font-extrabold uppercase text-slate-600 leading-none">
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
  activeTurnPlayerColor?: string;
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
      a.isTurnPlayer !== b.isTurnPlayer ||
      a.emoteEventId !== b.emoteEventId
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
    prev.activeTurnPlayerColor === next.activeTurnPlayerColor &&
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
  activeTurnPlayerColor,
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
  const hasMultipleTokens = playersHere.length >= 2;
  const useTwoByTwoGrid = playersHere.length >= 3;

  const barPositionClass =
    side === 'bottom'
      ? 'top-0 inset-x-0 h-[10px] sm:h-[14px] xl:h-[16px] flex-row border-b border-slate-900/20'
      : side === 'top'
        ? 'bottom-0 inset-x-0 h-[10px] sm:h-[14px] xl:h-[16px] flex-row border-t border-slate-900/20'
        : side === 'left'
          ? 'right-0 inset-y-0 w-[10px] sm:w-[14px] xl:w-[16px] flex-col border-l border-slate-900/20'
          : 'left-0 inset-y-0 w-[10px] sm:w-[14px] xl:w-[16px] flex-col border-r border-slate-900/20';

  const contentPaddingClass = colorGradient
    ? side === 'bottom'
      ? 'pt-[11px] sm:pt-[15px] xl:pt-[17px]'
      : side === 'top'
        ? 'pb-[11px] sm:pb-[15px] xl:pb-[17px]'
        : side === 'left'
          ? 'pr-[11px] sm:pr-[15px] xl:pr-[17px]'
          : 'pl-[11px] sm:pl-[15px] xl:pl-[17px]'
    : '';

  // Dải viền chủ sở hữu dọc mép ngoài ô (dễ nhận biết ngay khu đất của ai)
  const ownerAccentBarClass =
    side === 'top'
      ? 'top-0 inset-x-0 h-[3px] sm:h-[4px]'
      : side === 'left'
        ? 'left-0 inset-y-0 w-[3px] sm:w-[4px]'
        : side === 'right'
          ? 'right-0 inset-y-0 w-[3px] sm:w-[4px]'
          : 'bottom-0 inset-x-0 h-[3px] sm:h-[4px]';

  // Chấm màu chủ sở hữu đặt gọn ở góc mép ngoài, tách xa chữ tên ô và giá tiền
  const ownerDotPosClass =
    side === 'top'
      ? 'top-[3px] right-[2px] sm:top-[4px] sm:right-[3px]'
      : side === 'left'
        ? 'bottom-[2px] left-[3px] sm:bottom-[3px] sm:left-[4px]'
        : side === 'right'
          ? 'bottom-[2px] right-[3px] sm:bottom-[3px] sm:right-[4px]'
          : 'bottom-[3px] right-[2px] sm:bottom-[4px] sm:right-[3px]';

  // Đổ viền chủ sở hữu + viền phát sáng dịu (soft glow) khi người đang tới lượt đứng tại ô này
  const shadowLayers: string[] = [];
  if (ownerColor) {
    shadowLayers.push(
      isMortgaged
        ? `inset 0 0 0 1px ${ownerColor}99`
        : `inset 0 0 0 1px ${ownerColor}aa, 0 2px 10px ${ownerColor}45`
    );
  }
  if (activeTurnPlayerColor) {
    shadowLayers.push(
      `0 0 0 2px ${activeTurnPlayerColor}`,
      `0 0 15px 2px ${activeTurnPlayerColor}88`
    );
  }

  const tileStyle: CSSProperties = {
    gridRow: row,
    gridColumn: col,
    ...(activeTurnPlayerColor
      ? {
          borderColor: activeTurnPlayerColor,
          borderBottomColor: activeTurnPlayerColor,
        }
      : ownerColor
        ? {
            borderColor: ownerColor,
            borderBottomColor: ownerColor,
          }
        : {}),
    ...(shadowLayers.length > 0 ? { boxShadow: shadowLayers.join(', ') } : {}),
  };

  const hasHighZ =
    isHighlighted ||
    Boolean(activeTurnPlayerColor) ||
    Boolean(floatingDelta) ||
    Boolean(landingRipple);
  const isTopRow = row === 1;

  return (
    <button
      type="button"
      data-testid={`board-tile-${tile.id}`}
      data-active-standing={activeTurnPlayerColor ? 'true' : undefined}
      onClick={() => onSelectTile(tile.id)}
      style={tileStyle}
      className={`relative flex flex-col justify-between items-center overflow-visible rounded-[5px] sm:rounded-[7px] border border-b-2 text-center transition-transform duration-150 hover:z-30 hover:scale-[1.06] hover:border-emerald-500 hover:shadow-xl active:scale-[0.98] cursor-pointer ${
        isCorner
          ? 'tile-corner-bright'
          : isMortgaged
            ? 'bg-slate-200 border-rose-500 border-b-rose-600'
            : 'tile-bright-card'
      } ${
        isHighlighted
          ? 'ring-2 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.8)]'
          : ''
      } ${hasHighZ ? 'z-20' : ownerColor ? 'z-[5]' : 'z-0'}`}
      title={`#${tile.id} ${tile.name}${ownerName ? ` (Chủ: ${ownerName})` : ''}${isMortgaged ? ' [ĐÃ THẾ CHẤP]' : ''}`}
    >
      {/* Lớp bên trong bo góc: ánh màu chủ sở hữu, dải nhóm màu, nhà/khách sạn, băng rôn thế chấp */}
      <div className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none">
        {activeTurnPlayerColor && !isMortgaged && (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 50%, ${activeTurnPlayerColor}1c 0%, ${activeTurnPlayerColor}08 75%, transparent 100%)`,
            }}
          />
        )}

        {ownerColor && !isMortgaged && (
          <>
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(180deg, ${ownerColor}12 0%, ${ownerColor}18 60%, ${ownerColor}2e 100%)`,
              }}
            />
            <div
              data-testid={`owner-badge-${tile.id}`}
              className={`absolute ${ownerAccentBarClass}`}
              style={{
                backgroundColor: ownerColor,
              }}
            />
            <span
              data-testid={`owner-dot-${tile.id}`}
              aria-hidden="true"
              className={`absolute ${ownerDotPosClass} w-[5px] h-[5px] sm:w-[7px] sm:h-[7px] rounded-full border border-white/95 shadow-sm z-10`}
              style={{
                backgroundColor: ownerColor,
              }}
            />
          </>
        )}

        {/* Dải màu nhóm đất rực rỡ + Nhà cấp 1–4 & Khách sạn sắc nét ở rìa trong */}
        {colorGradient && (
          <div
            data-testid={`building-strip-${tile.id}`}
            className={`absolute ${barPositionClass} flex items-center justify-center px-[1px]`}
            style={{ background: colorGradient }}
          >
            <Building2DStrip
              tileId={tile.id}
              houses={houses}
              ownerColor={ownerColor}
              isVerticalBar={isVerticalBar}
            />
          </div>
        )}

        {/* Băng rôn chéo THẾ CHẤP */}
        {isMortgaged && (
          <div
            data-testid={`mortgaged-badge-${tile.id}`}
            className="absolute inset-0 bg-slate-900/30 z-20 flex items-center justify-center"
          >
            <span className="w-[145%] text-center -rotate-[22deg] bg-rose-600 text-white border-y border-rose-200/80 text-[4.5px] sm:text-[7px] font-black uppercase tracking-wider py-[1px] sm:py-[2px] shadow">
              THẾ CHẤP
            </span>
          </div>
        )}
      </div>

      {/* Nội dung 4 ô góc hoặc 36 ô thường với chữ đen đậm #0F172A đọc nét căng */}
      {isCorner ? (
        <div className="relative z-10 w-full h-full">
          <CornerVectorArtwork tile={tile} />
        </div>
      ) : (
        <div
          className={`relative z-10 w-full h-full flex flex-col items-center ${
            priceLabel ? 'justify-between' : 'justify-center'
          } px-[2px] py-[2px] sm:px-1 sm:py-[3.5px] ${contentPaddingClass} ${
            isMortgaged ? 'opacity-45' : ''
          }`}
        >
          <div className="flex flex-col items-center justify-start gap-[1px] sm:gap-[2px] w-full min-h-0">
            <NonCornerVectorIcon tile={tile} />
            <span className="text-[5.5px] sm:text-[8.5px] xl:text-[9.5px] font-extrabold text-[#0F172A] leading-[1.06] tracking-[-0.02em] break-words w-full">
              {tile.shortName}
            </span>
          </div>

          {priceLabel && (
            <span
              className={`text-[5px] sm:text-[8px] xl:text-[8.5px] font-black leading-none font-mono-pin ${
                tile.type === 'tax' ? 'text-rose-700' : 'text-emerald-700'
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

      {/* Quân cờ dạng pin tròn căn giữa vùng trống của ô, tự xếp lưới 2x2 / hàng ngang và thu nhẹ khi đông người */}
      {hasTokens && (
        <div
          className={`absolute inset-0 ${contentPaddingClass} flex items-center justify-center pointer-events-none z-20 p-[3px]`}
        >
          <div
            className={`${
              useTwoByTwoGrid
                ? 'grid grid-cols-2 place-items-center gap-[2px] scale-90'
                : hasMultipleTokens
                  ? 'flex items-center justify-center gap-[2px] scale-90'
                  : 'flex items-center justify-center'
            }`}
          >
            {playersHere.map((p) => {
              const token = getTokenOption(p.tokenId);
              const hopKey = p.isMoving ? `${p.id}-hop-${p.stepTick}` : p.id;
              const tokenStyle = {
                backgroundColor: token.color,
                '--token-glow': token.color,
              } as CSSProperties;

              const emoteOpt =
                p.emoteEventId && p.emoteId ? getEmoteOption(p.emoteId) : null;

              return (
                <span
                  key={hopKey}
                  data-testid={`token-${p.id}`}
                  className={`relative token-piece token-pin-3d will-change-transform rounded-full flex items-center justify-center text-white border-[1.5px] border-white ring-1 ring-slate-900/40 ${
                    useTwoByTwoGrid
                      ? 'w-2.5 h-2.5 sm:w-[15px] sm:h-[15px] xl:w-[17px] xl:h-[17px]'
                      : 'w-3 h-3 sm:w-[18px] sm:h-[18px] xl:w-[20px] xl:h-[20px]'
                  } ${p.isMoving ? 'animate-token-hop' : ''} ${
                    p.isTurnPlayer ? 'token-active-glow' : ''
                  }`}
                  style={tokenStyle}
                >
                  {emoteOpt && (
                    <span
                      key={p.emoteEventId}
                      data-testid={`token-emote-bubble-${p.id}`}
                      aria-hidden="true"
                      className="animate-emote-bubble pointer-events-none absolute -top-6 left-1/2 z-40 rounded-full bg-slate-950/95 border border-amber-300/70 px-1.5 py-0.5 text-xs sm:text-sm leading-none shadow-lg"
                    >
                      {emoteOpt.emoji}
                    </span>
                  )}
                  <TokenVectorIcon
                    tokenId={p.tokenId}
                    className={
                      useTwoByTwoGrid
                        ? 'w-1.5 h-1.5 sm:w-2 sm:h-2 xl:w-2.5 xl:h-2.5 stroke-[2.6]'
                        : 'w-2 h-2 sm:w-2.5 sm:h-2.5 xl:w-3 xl:h-3 stroke-[2.6]'
                    }
                  />
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Chữ số tiền bay nổi (+tr xanh ngọc / -tr đỏ hồng) */}
      {floatingDelta && (
        <span
          key={floatingDelta.id}
          data-testid={`floating-money-tile-${tile.id}`}
          aria-hidden="true"
          className={`${
            isTopRow ? 'animate-money-float-down bottom-0' : 'animate-money-float top-0'
          } pointer-events-none absolute left-1/2 z-40 whitespace-nowrap font-mono-pin text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-full border shadow-lg ${
            floatingDelta.amount >= 0
              ? 'bg-emerald-500 text-slate-950 border-emerald-200 shadow-emerald-500/40'
              : 'bg-rose-600 text-white border-rose-300 shadow-rose-500/40'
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
