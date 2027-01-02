import {
  Building2,
  Bus,
  Droplets,
  Hammer,
  Home,
  Landmark,
  LockOpen,
  TrendingDown,
  X,
  Zap,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  getHouseSellValue,
  getUnmortgageCost,
  isBuyableTile,
} from '@shared/boardData';
import type {
  GameState,
  Player,
  PropertyColorGroup,
} from '@shared/types';
import type { PropertyManagementCallbacks } from './TitleDeedModal';

interface AssetManagerContentProps {
  player: Player;
  game: GameState;
  isMyTurn: boolean;
  isConnected: boolean;
  management: PropertyManagementCallbacks;
  onInspectTile?: (tileId: number) => void;
}

interface AssetManagerModalProps extends AssetManagerContentProps {
  onClose: () => void;
}

const COLOR_ORDER: PropertyColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

export function AssetManagerContent({
  player,
  game,
  isMyTurn,
  isConnected,
  management,
  onInspectTile,
}: AssetManagerContentProps) {
  const isDebtor =
    game.turnPhase === 'DEBT_RESOLUTION' && game.debt?.debtorId === player.id;
  const canManageNormal =
    isMyTurn &&
    isConnected &&
    (game.turnPhase === 'WAITING_ROLL' || game.turnPhase === 'END_TURN');
  const canLiquidate =
    isConnected &&
    (canManageNormal ||
      isDebtor ||
      (isMyTurn && game.turnPhase === 'DECISION_BUY'));

  const myPropertyIds = Object.values(game.properties)
    .filter((p) => p.ownerId === player.id)
    .map((p) => p.tileId);

  const groupedProperties = COLOR_ORDER.map((group) => {
    const allInGroup = getColorGroupTiles(group);
    const ownedInGroup = allInGroup.filter(
      (t) => game.properties[t.id]?.ownerId === player.id
    );
    return { group, allInGroup, ownedInGroup };
  }).filter((g) => g.ownedInGroup.length > 0);

  const myStationsAndUtils = myPropertyIds
    .map((id) => BOARD_TILES[id])
    .filter(
      (t): t is Extract<(typeof BOARD_TILES)[number], { type: 'station' | 'utility' }> =>
        Boolean(t && (t.type === 'station' || t.type === 'utility'))
    );

  return (
    <div className="space-y-3.5">
      {!canManageNormal && !isDebtor && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 px-3.5 py-2.5 text-xs text-amber-200 font-medium leading-relaxed">
          Bạn có thể xây/bán nhà, thế chấp hoặc chuộc đất trong lượt của mình (trước khi tung hoặc trước khi kết thúc lượt), hoặc bán/thế chấp khi đang xử lý nợ.
        </div>
      )}

      {myPropertyIds.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-2xl bg-slate-950/50 border border-dashed border-white/15 text-sm text-slate-400">
          Bạn chưa sở hữu ô đất, bến xe hoặc công ty tiện ích nào. Hãy tung xúc xắc mua đất hoặc tham gia đấu giá!
        </div>
      ) : (
        <>
          {/* Nhóm Bất động sản theo màu */}
          {groupedProperties.map(({ group, allInGroup, ownedInGroup }) => {
            const meta = COLOR_GROUP_META[group];
            const ownsFull = ownedInGroup.length === allInGroup.length;
            const anyMortgaged = allInGroup.some(
              (t) => game.properties[t.id]?.isMortgaged
            );
            const anyHouses = allInGroup.some(
              (t) => (game.properties[t.id]?.houses ?? 0) > 0
            );
            const minHouses = ownsFull
              ? Math.min(
                  ...allInGroup.map((t) => game.properties[t.id]?.houses ?? 0)
                )
              : 0;
            const maxHouses = ownsFull
              ? Math.max(
                  ...allInGroup.map((t) => game.properties[t.id]?.houses ?? 0)
                )
              : 0;

            return (
              <div
                key={group}
                className="rounded-2xl border border-white/10 overflow-hidden bg-slate-800/50"
              >
                <div
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs font-extrabold"
                  style={{ backgroundColor: meta.hex, color: meta.textHex }}
                >
                  <span>
                    Nhóm {meta.name} ({ownedInGroup.length}/{allInGroup.length})
                  </span>
                  <span>
                    {ownsFull
                      ? anyMortgaged
                        ? 'Đủ bộ • Có ô thế chấp'
                        : 'Đủ bộ màu • Xây đều ✓'
                      : 'Chưa đủ bộ màu'}
                  </span>
                </div>

                <div className="divide-y divide-white/10">
                  {ownedInGroup.map((tile) => {
                    const prop = game.properties[tile.id]!;
                    const canBuild =
                      canManageNormal &&
                      ownsFull &&
                      !anyMortgaged &&
                      prop.houses < 5 &&
                      prop.houses === minHouses &&
                      player.money >= tile.houseCost;
                    const canSell =
                      (canManageNormal || isDebtor) &&
                      isConnected &&
                      prop.houses > 0 &&
                      prop.houses === maxHouses;
                    const canMortgage =
                      canLiquidate && !prop.isMortgaged && !anyHouses;
                    const unmortgageCost = getUnmortgageCost(tile);
                    const canUnmortgage =
                      canManageNormal &&
                      prop.isMortgaged &&
                      player.money >= unmortgageCost;

                    return (
                      <div
                        key={tile.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center justify-between sm:justify-start gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onInspectTile?.(tile.id)}
                              className="min-h-[40px] px-2.5 py-1.5 -ml-2.5 rounded-xl font-bold text-sm text-white hover:bg-white/10 hover:text-indigo-200 inline-flex items-center gap-1.5 text-left cursor-pointer transition"
                            >
                              <span>{tile.name}</span>
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white/10 text-indigo-200 border border-white/15 shrink-0">
                                Sổ Đỏ
                              </span>
                            </button>
                            {prop.isMortgaged && (
                              <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 border border-rose-400/40">
                                ĐÃ THẾ CHẤP
                              </span>
                            )}
                            {prop.houses > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  prop.houses === 5
                                    ? 'bg-rose-500/25 text-rose-300'
                                    : 'bg-emerald-500/25 text-emerald-300'
                                }`}
                              >
                                {prop.houses === 5 ? (
                                  <>
                                    <Building2 className="w-3 h-3" />
                                    Khách sạn
                                  </>
                                ) : (
                                  <>
                                    <Home className="w-3 h-3" />
                                    {prop.houses} nhà
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Xây: {tile.houseCost}tr • Bán: +{getHouseSellValue(tile)}
                            tr • Thế chấp: +{tile.mortgageValue}tr • Chuộc:{' '}
                            {unmortgageCost}tr
                          </div>
                        </div>

                        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!canBuild}
                            onClick={() => management.onBuildHouse(tile.id)}
                            className="min-h-[44px] sm:min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition"
                          >
                            <Hammer className="w-3.5 h-3.5 shrink-0" />
                            <span>{prop.houses === 4 ? 'K.Sạn' : '+Nhà'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={!canSell}
                            onClick={() => management.onSellHouse(tile.id)}
                            className="min-h-[44px] sm:min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition"
                          >
                            <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                            <span>Bán nhà</span>
                          </button>

                          {!prop.isMortgaged ? (
                            <button
                              type="button"
                              disabled={!canMortgage}
                              onClick={() => management.onMortgage(tile.id)}
                              className="min-h-[44px] sm:min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition"
                            >
                              <Landmark className="w-3.5 h-3.5 shrink-0" />
                              <span>Thế chấp</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!canUnmortgage}
                              onClick={() => management.onUnmortgage(tile.id)}
                              className="min-h-[44px] sm:min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition"
                            >
                              <LockOpen className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Chuộc {unmortgageCost}tr</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Bến xe & Công ty Điện/Nước */}
          {myStationsAndUtils.length > 0 && (
            <div className="rounded-2xl border border-white/10 overflow-hidden bg-slate-900/60">
              <div className="px-3.5 py-2.5 bg-slate-800/90 text-slate-100 text-xs font-extrabold border-b border-white/10">
                Bến Xe & Công Ty Tiện Ích ({myStationsAndUtils.length})
              </div>
              <div className="divide-y divide-white/10">
                {myStationsAndUtils.map((tile) => {
                  if (!isBuyableTile(tile)) return null;
                  const prop = game.properties[tile.id]!;
                  const unmortgageCost = getUnmortgageCost(tile);
                  const canMortgage = canLiquidate && !prop.isMortgaged;
                  const canUnmortgage =
                    canManageNormal &&
                    prop.isMortgaged &&
                    player.money >= unmortgageCost;

                  return (
                    <div
                      key={tile.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {tile.type === 'station' ? (
                            <Bus className="w-4 h-4 text-sky-400 shrink-0" />
                          ) : tile.utilityKind === 'electric' ? (
                            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <Droplets className="w-4 h-4 text-cyan-400 shrink-0" />
                          )}
                          <button
                            type="button"
                            onClick={() => onInspectTile?.(tile.id)}
                            className="min-h-[40px] px-2 py-1.5 -ml-2 rounded-xl font-bold text-sm text-white hover:bg-white/10 hover:text-indigo-200 inline-flex items-center gap-1.5 cursor-pointer transition"
                          >
                            <span>{tile.name}</span>
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white/10 text-indigo-200 border border-white/15 shrink-0">
                              Sổ Đỏ
                            </span>
                          </button>
                          {prop.isMortgaged && (
                            <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 border border-rose-400/40">
                              ĐÃ THẾ CHẤP
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Thế chấp: +{tile.mortgageValue}tr • Chuộc:{' '}
                          {unmortgageCost}tr
                        </div>
                      </div>

                      <div className="shrink-0">
                        {!prop.isMortgaged ? (
                          <button
                            type="button"
                            disabled={!canMortgage}
                            onClick={() => management.onMortgage(tile.id)}
                            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <Landmark className="w-3.5 h-3.5" />
                            Thế chấp (+{tile.mortgageValue}tr)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canUnmortgage}
                            onClick={() => management.onUnmortgage(tile.id)}
                            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <LockOpen className="w-3.5 h-3.5" />
                            Chuộc ({unmortgageCost}tr)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AssetManagerModal({
  player,
  game,
  isMyTurn,
  isConnected,
  management,
  onInspectTile,
  onClose,
}: AssetManagerModalProps) {
  const myCount = Object.values(game.properties).filter(
    (p) => p.ownerId === player.id
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quản lý tài sản"
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-white/15 overflow-hidden flex flex-col max-h-[90dvh] animate-sheet-up sm:animate-card-reveal text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-4 sm:py-4 bg-gradient-to-r from-indigo-950/90 via-slate-900 to-emerald-950/80 border-b border-white/10 text-white shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                <Building2 className="w-5 h-5 text-emerald-400" />
                Quản lý Tài sản — {player.name}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Số dư hiện tại:{' '}
                <strong
                  className={`font-mono-pin ${
                    player.money < 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {formatMoney(player.money)}
                </strong>{' '}
                • Sở hữu {myCount} sổ đỏ
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng quản lý tài sản"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 pb-safe overflow-y-auto overscroll-contain custom-scrollbar flex-1">
          <AssetManagerContent
            player={player}
            game={game}
            isMyTurn={isMyTurn}
            isConnected={isConnected}
            management={management}
            onInspectTile={(tid) => {
              onClose();
              onInspectTile?.(tid);
            }}
          />
        </div>
      </div>
    </div>
  );
}
