import { memo } from 'react';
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

function getTileIcon(tile: BoardTile): string {
  switch (tile.type) {
    case 'go':
      return '🏁';
    case 'jail':
      return '⛓️';
    case 'free_parking':
      return '🅿️';
    case 'go_to_jail':
      return '🚓';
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

  const tileIcon = getTileIcon(tile);
  const isVerticalBar = side === 'left' || side === 'right';
  const barPositionClass =
    side === 'bottom'
      ? 'top-0 inset-x-0 h-[6px] sm:h-[10px] xl:h-[12px] flex-row'
      : side === 'top'
        ? 'bottom-0 inset-x-0 h-[6px] sm:h-[10px] xl:h-[12px] flex-row'
        : side === 'left'
          ? 'right-0 inset-y-0 w-[6px] sm:w-[10px] xl:w-[12px] flex-col'
          : 'left-0 inset-y-0 w-[6px] sm:w-[10px] xl:w-[12px] flex-col';

  const contentPaddingClass = colorHex
    ? side === 'bottom'
      ? 'pt-[7px] sm:pt-[11px] xl:pt-[13px]'
      : side === 'top'
        ? 'pb-[7px] sm:pb-[11px] xl:pb-[13px]'
        : side === 'left'
          ? 'pr-[7px] sm:pr-[11px] xl:pr-[13px]'
          : 'pl-[7px] sm:pl-[11px] xl:pl-[13px]'
    : '';

  return (
    <button
      type="button"
      data-testid={`board-tile-${tile.id}`}
      onClick={() => onSelectTile(tile.id)}
      style={{
        gridRow: row,
        gridColumn: col,
        boxShadow: ownerColor ? `inset 0 0 0 2px ${ownerColor}` : undefined,
      }}
      className={`relative flex flex-col justify-between items-center overflow-hidden rounded-[3px] sm:rounded-[5px] border text-center transition-transform duration-150 hover:z-20 hover:scale-[1.06] hover:shadow-lg cursor-pointer ${
        isCorner
          ? 'bg-gradient-to-br from-amber-50 to-amber-100/90 border-amber-300 p-[1px] sm:p-0.5'
          : isMortgaged
            ? 'bg-slate-200/90 border-rose-400/70 p-[1px] sm:p-0.5'
            : 'bg-[#f6fbf7] border-emerald-900/20 p-[1px] sm:p-0.5'
      } ${isHighlighted ? 'ring-2 ring-amber-400 z-10' : ''}`}
      title={`#${tile.id} ${tile.name}${ownerName ? ` (Chủ: ${ownerName})` : ''}${isMortgaged ? ' [ĐÃ THẾ CHẤP]' : ''}`}
    >
      {colorHex && (
        <div
          className={`absolute ${barPositionClass} flex items-center justify-center gap-[1px] sm:gap-[2px] px-[1px]`}
          style={{ backgroundColor: colorHex }}
        >
          {houses === 5 ? (
            <span
              data-testid={`hotel-${tile.id}`}
              className="w-1.5 h-1.5 sm:w-2.5 sm:h-2.5 xl:w-3 xl:h-3 rounded-[2px] bg-rose-600 border border-white shadow-sm flex items-center justify-center text-[5px] sm:text-[7px] xl:text-[8px] font-black text-white leading-none"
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
                } rounded-[1px] bg-emerald-400 border border-white shadow-sm`}
                title={`${houses} nhà`}
              />
            ))
          ) : null}
        </div>
      )}

      {ownerColor && (
        <span
          className="absolute top-[1px] right-[1px] sm:top-0.5 sm:right-0.5 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full border border-white shadow-sm z-10"
          style={{ backgroundColor: ownerColor }}
        />
      )}

      <div
        className={`w-full h-full flex flex-col items-center justify-between ${contentPaddingClass} ${
          isMortgaged ? 'opacity-65' : ''
        }`}
      >
        <div className="flex-1 flex flex-col items-center justify-center w-full px-[1px] leading-none min-h-0">
          {tileIcon && (
            <span className="text-[9px] sm:text-sm xl:text-base leading-none mb-[1px]">
              {tileIcon}
            </span>
          )}
          <span className="text-[5.5px] sm:text-[8px] xl:text-[9px] font-extrabold text-slate-900 leading-[1.06] line-clamp-2 break-words">
            {tile.shortName}
          </span>
        </div>

        {priceLabel && (
          <span className="text-[5px] sm:text-[7.5px] xl:text-[8px] font-bold text-emerald-800 leading-none pb-[1px]">
            {priceLabel}
          </span>
        )}
      </div>

      {isMortgaged && (
        <div
          data-testid={`mortgaged-badge-${tile.id}`}
          className="absolute inset-x-0 bottom-[1px] sm:bottom-1 z-10 flex justify-center pointer-events-none"
        >
          <span className="text-[4.5px] sm:text-[6.5px] font-black uppercase tracking-tight px-0.5 sm:px-1 py-[0.5px] rounded bg-rose-600 text-white shadow">
            THẾ CHẤP
          </span>
        </div>
      )}

      {playersHere.length > 0 && (
        <div className="absolute inset-0 flex flex-wrap items-center justify-center content-center gap-[1px] sm:gap-0.5 p-[1px] pointer-events-none z-10">
          {playersHere.map((p) => {
            const token = getTokenOption(p.tokenId);
            const hopKey = p.isMoving ? `${p.id}-hop-${p.stepTick}` : p.id;
            return (
              <span
                key={hopKey}
                data-testid={`token-${p.id}`}
                className={`token-piece will-change-transform w-3.5 h-3.5 sm:w-5 sm:h-5 xl:w-6 xl:h-6 rounded-full flex items-center justify-center text-[8px] sm:text-[11px] xl:text-xs shadow-md border border-white sm:border-[1.5px] ${
                  p.isMoving ? 'animate-token-hop' : ''
                } ${p.isTurnPlayer ? 'ring-2 ring-amber-300' : ''}`}
                style={{ backgroundColor: token.color }}
              >
                {token.icon}
              </span>
            );
          })}
        </div>
      )}
    </button>
  );
}, areTilePropsEqual);
