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

/** 4 ô góc chuẩn Monopoly cỡ lớn (1.45fr) sắc nét trên nền thẻ sáng */
function CornerVectorArtwork({ tile }: { tile: BoardTile }) {
  if (tile.type === 'go') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-start gap-0.5 sm:gap-1 pt-[3px] sm:pt-1.5 px-1 select-none">
        <span className="text-[5px] sm:text-[8px] xl:text-[9px] font-black font-mono-pin text-emerald-800 bg-emerald-100 border border-emerald-400/80 rounded-full px-1 sm:px-2 py-[0.5px] leading-tight shadow-sm">
          +200tr
        </span>
        <div className="flex flex-col items-center justify-center gap-0.5 leading-none mt-[1px]">
          <div className="w-4 h-4 sm:w-7 sm:h-7 xl:w-8 xl:h-8 rounded-lg sm:rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 border-b-2 border-emerald-800 shadow-md flex items-center justify-center text-white">
            <ArrowBigLeft className="w-3 h-3 sm:w-4 sm:h-4 fill-current" />
          </div>
          <span className="text-[5.5px] sm:text-[9px] xl:text-[10px] font-black tracking-tight text-slate-900 leading-none">
            BẮT ĐẦU
          </span>
        </div>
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
  const isCrowded = playersHere.length >= 3;

  const barPositionClass =
    side === 'bottom'
      ? 'top-0 inset-x-0 h-[7px] sm:h-[11px] xl:h-[13px] flex-row border-b border-slate-900/20'
      : side === 'top'
        ? 'bottom-0 inset-x-0 h-[7px] sm:h-[11px] xl:h-[13px] flex-row border-t border-slate-900/20'
        : side === 'left'
          ? 'right-0 inset-y-0 w-[7px] sm:w-[11px] xl:w-[13px] flex-col border-l border-slate-900/20'
          : 'left-0 inset-y-0 w-[7px] sm:w-[11px] xl:w-[13px] flex-col border-r border-slate-900/20';

  const contentPaddingClass = colorGradient
    ? side === 'bottom'
      ? 'pt-[8px] sm:pt-[12px] xl:pt-[14px]'
      : side === 'top'
        ? 'pb-[8px] sm:pb-[12px] xl:pb-[14px]'
        : side === 'left'
          ? 'pr-[8px] sm:pr-[12px] xl:pr-[14px]'
          : 'pl-[8px] sm:pl-[12px] xl:pl-[14px]'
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

  // Neo nhóm pin quân cờ gọn gàng ở góc ô, tự xếp lưới khi đông người, không che tên đất
  const tokenDockClass = isCorner
    ? tile.type === 'jail'
      ? 'top-[3px] left-[3px] flex-col items-start'
      : 'bottom-[3px] left-[3px] flex-row items-end'
    : side === 'top'
      ? 'top-[2px] right-[2px] flex-row-reverse items-start'
      : side === 'left'
        ? 'top-[2px] left-[2px] flex-row items-start'
        : side === 'right'
          ? 'top-[2px] right-[2px] flex-row-reverse items-start'
          : 'bottom-[2px] right-[2px] flex-row-reverse items-end';

  // Đổ viền chủ sở hữu rõ nét trên nền thẻ sáng
  const tileStyle: CSSProperties = {
    gridRow: row,
    gridColumn: col,
    ...(ownerColor
      ? {
          borderColor: ownerColor,
          borderBottomColor: ownerColor,
          boxShadow: isMortgaged
            ? `inset 0 0 0 1px ${ownerColor}99`
            : `inset 0 0 0 1px ${ownerColor}aa, 0 2px 10px ${ownerColor}45`,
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
      className={`relative flex flex-col justify-between items-center overflow-visible rounded-[4px] sm:rounded-[6px] border border-b-2 text-center transition-transform duration-150 hover:z-30 hover:scale-[1.06] hover:border-emerald-500 hover:shadow-xl cursor-pointer ${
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
          </>
        )}

        {/* Dải màu nhóm đất rực rỡ + Nhà xanh / Khách sạn đỏ */}
        {colorGradient && (
          <div
            className={`absolute ${barPositionClass} flex items-center justify-center gap-[1.5px] sm:gap-[2px] px-[1px]`}
            style={{ background: colorGradient }}
          >
            {houses === 5 ? (
              <span
                data-testid={`hotel-${tile.id}`}
                className="w-2 h-2 sm:w-3 sm:h-3 xl:w-3.5 xl:h-3.5 rounded-[2px] bg-rose-600 border border-white shadow-sm flex items-center justify-center text-[5px] sm:text-[7.5px] font-black text-white leading-none"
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
                  } rounded-[1.5px] bg-emerald-400 border border-white shadow-sm`}
                  title={`${houses} nhà`}
                />
              ))
            ) : null}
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
          className={`relative z-10 w-full h-full flex flex-col items-center justify-between px-[2px] py-[2px] sm:px-1 sm:py-[3.5px] ${contentPaddingClass} ${
            isMortgaged ? 'opacity-45' : ''
          }`}
        >
          <div className="flex-1 flex flex-col items-center justify-center gap-[1px] sm:gap-[2px] w-full min-h-0">
            <NonCornerVectorIcon tile={tile} />
            <span className="text-[5.5px] sm:text-[8.5px] xl:text-[9.5px] font-extrabold text-[#0F172A] leading-[1.06] tracking-[-0.02em] break-words w-full">
              {tile.shortName}
            </span>
          </div>

          {priceLabel && (
            <span
              className={`text-[5px] sm:text-[8px] xl:text-[8.5px] font-black leading-none font-mono-pin ${
                hasTokens && side === 'bottom' ? 'self-start pl-[1px]' : ''
              } ${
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

      {/* Quân cờ dạng pin tròn có bóng đổ nổi bật, tự động thu gọn khi đông người */}
      {hasTokens && (
        <div
          className={`absolute ${tokenDockClass} flex flex-wrap gap-[2px] max-w-[92%] pointer-events-none z-20`}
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
                className={`token-piece token-pin-3d will-change-transform rounded-full flex items-center justify-center text-white border-[1.5px] border-white ring-1 ring-slate-900/35 ${
                  isCrowded
                    ? 'w-2.5 h-2.5 sm:w-[14px] sm:h-[14px] xl:w-[16px] xl:h-[16px]'
                    : 'w-3 h-3 sm:w-[18px] sm:h-[18px] xl:w-[20px] xl:h-[20px]'
                } ${p.isMoving ? 'animate-token-hop' : ''} ${
                  p.isTurnPlayer ? 'token-active-glow' : ''
                }`}
                style={tokenStyle}
              >
                <TokenVectorIcon
                  tokenId={p.tokenId}
                  className={
                    isCrowded
                      ? 'w-1.5 h-1.5 sm:w-2 sm:h-2 xl:w-2.5 xl:h-2.5 stroke-[2.6]'
                      : 'w-2 h-2 sm:w-2.5 sm:h-2.5 xl:w-3 xl:h-3 stroke-[2.6]'
                  }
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
