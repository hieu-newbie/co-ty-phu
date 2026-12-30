import { memo, useMemo } from 'react';
import { Map as MapIcon, Minimize2 } from 'lucide-react';
import { BOARD_TILES, COLOR_GROUP_META } from '@shared/boardData';
import type { GameRoom, Player } from '@shared/types';
import { getTileGridPosition } from './BoardTileCell';

interface Minimap2DProps {
  room: GameRoom;
  activePlayer: Player | null;
  highlightedTileId: number | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onSelectTile: (tileId: number) => void;
}

const MINIMAP_GRID_POSITIONS = BOARD_TILES.map((tile) =>
  getTileGridPosition(tile.id)
);

/**
 * Minimap 2D dạng radar góc trên bên trái khi đang chơi ở chế độ 3D:
 * - Tự thu gọn kích thước trên màn hình điện thoại dọc (92x92px) và có nút thu gọn/mở rộng
 *   để không bao giờ đè lên thẻ lượt góc trên phải hay che quân cờ ở màn 360px–430px.
 * - Bấm trực tiếp vào bất kỳ ô nào trên Minimap sẽ mở chi tiết Sổ Đỏ.
 */
export const Minimap2D = memo(function Minimap2D({
  room,
  activePlayer,
  highlightedTileId,
  collapsed = false,
  onToggleCollapse,
  onSelectTile,
}: Minimap2DProps) {
  const game = room.gameState!;

  const playersById = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  const playersByTile = useMemo(() => {
    const map = new Map<number, Player[]>();
    for (const p of room.players) {
      if (p.isBankrupt) continue;
      const arr = map.get(p.position);
      if (arr) arr.push(p);
      else map.set(p.position, [p]);
    }
    return map;
  }, [room.players]);

  const activeTile = activePlayer
    ? BOARD_TILES[activePlayer.position]
    : undefined;

  if (collapsed) {
    return (
      <button
        type="button"
        data-testid="minimap-toggle-btn"
        onClick={onToggleCollapse}
        aria-label="Mở rộng bản đồ thu nhỏ"
        title="Mở rộng Minimap 40 ô"
        className="pointer-events-auto min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 backdrop-blur-[10px] border border-emerald-300/35 text-slate-100 shadow-[0_0_18px_rgba(16,185,129,0.22),0_12px_28px_rgba(2,6,23,0.6)] inline-flex items-center gap-1.5 text-[11px] font-extrabold transition cursor-pointer"
      >
        <MapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Bản đồ</span>
        {activeTile && (
          <span className="font-mono-pin text-[10px] text-amber-300">
            #{activeTile.id}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      data-testid="minimap-2d"
      className="relative pointer-events-auto bg-slate-950/80 backdrop-blur-[10px] border border-emerald-300/35 rounded-2xl p-1 sm:p-1.5 shadow-[0_0_24px_rgba(16,185,129,0.24),0_16px_36px_rgba(2,6,23,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] w-[92px] h-[92px] sm:w-[148px] sm:h-[148px] flex flex-col select-none"
      aria-label="Bản đồ thu nhỏ 40 ô"
    >
      {onToggleCollapse && (
        <button
          type="button"
          data-testid="minimap-toggle-btn"
          onClick={onToggleCollapse}
          aria-label="Thu gọn bản đồ thu nhỏ"
          title="Thu gọn Minimap"
          className="absolute -bottom-2 -right-2 z-30 w-6 h-6 sm:w-6 sm:h-6 rounded-full bg-slate-900 hover:bg-slate-800 border border-white/25 text-slate-200 flex items-center justify-center shadow-lg transition cursor-pointer"
        >
          <Minimize2 className="w-3 h-3" />
        </button>
      )}

      <div
        className="w-full h-full grid gap-[1px] bg-slate-800/80 p-[1.5px] sm:p-[2px] rounded-xl"
        style={{
          gridTemplateColumns: '1.35fr repeat(9, minmax(0, 1fr)) 1.35fr',
          gridTemplateRows: '1.35fr repeat(9, minmax(0, 1fr)) 1.35fr',
        }}
      >
        {BOARD_TILES.map((tile, idx) => {
          const { row, col } = MINIMAP_GRID_POSITIONS[idx];
          const ownership = game.properties[tile.id];
          const owner = ownership ? playersById.get(ownership.ownerId) : undefined;
          const playersHere = playersByTile.get(tile.id);
          const isHighlighted = highlightedTileId === tile.id;
          const groupHex =
            tile.type === 'property' ? COLOR_GROUP_META[tile.colorGroup].hex : null;

          const baseBg = owner
            ? owner.color
            : groupHex
              ? `${groupHex}66`
              : tile.type === 'go'
                ? '#10b981'
                : tile.type === 'jail'
                  ? '#ea580c'
                  : tile.type === 'free_parking'
                    ? '#0284c7'
                    : tile.type === 'go_to_jail'
                      ? '#e11d48'
                      : '#334155';

          return (
            <button
              key={tile.id}
              type="button"
              data-testid={`minimap-tile-${tile.id}`}
              onClick={() => onSelectTile(tile.id)}
              title={`#${tile.id} ${tile.name}${owner ? ` (${owner.name})` : ''}`}
              style={{
                gridRow: row,
                gridColumn: col,
                backgroundColor: baseBg,
              }}
              className={`relative rounded-[2px] transition hover:brightness-125 cursor-pointer flex items-center justify-center ${
                isHighlighted ? 'ring-1 ring-amber-300 z-10' : ''
              } ${ownership?.isMortgaged ? 'opacity-45' : ''}`}
            >
              {ownership && ownership.houses > 0 && !playersHere && (
                <span
                  className={`w-[2.5px] h-[2.5px] sm:w-[4px] sm:h-[4px] rounded-full ${
                    ownership.houses === 5
                      ? 'bg-amber-300 shadow-[0_0_4px_#fde047]'
                      : 'bg-white'
                  }`}
                />
              )}

              {playersHere && playersHere.length > 0 && (
                <span className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                  {playersHere.map((p) => {
                    const isTurn = activePlayer?.id === p.id;
                    return (
                      <span
                        key={p.id}
                        data-testid={`minimap-player-${p.id}`}
                        className={`rounded-full border border-white ${
                          isTurn
                            ? 'w-2 h-2 sm:w-3 sm:h-3 ring-1 sm:ring-2 ring-amber-300 shadow-[0_0_8px_#fde047] z-30'
                            : 'w-1.5 h-1.5 sm:w-2 sm:h-2'
                        }`}
                        style={{ backgroundColor: p.color }}
                      />
                    );
                  })}
                </span>
              )}
            </button>
          );
        })}

        {/* Lõi trung tâm Minimap */}
        <div
          style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
          className="rounded-lg bg-[#0a1d19] border border-emerald-400/20 flex flex-col items-center justify-center text-center p-0.5 sm:p-1 overflow-hidden pointer-events-none"
        >
          <span className="hidden sm:inline text-[8px] font-black uppercase tracking-wider text-emerald-300/80 leading-none">
            MINIMAP
          </span>
          <span className="text-[7px] sm:text-[10px] font-extrabold text-white truncate max-w-full leading-tight">
            {activeTile ? `#${activeTile.id} ${activeTile.shortName}` : '40 Ô'}
          </span>
          <span className="mt-0.5 text-[6.5px] sm:text-[8.5px] font-mono-pin font-bold text-amber-300/90 leading-none">
            {Object.keys(game.properties).length}/28 đất
          </span>
        </div>
      </div>
    </div>
  );
});
