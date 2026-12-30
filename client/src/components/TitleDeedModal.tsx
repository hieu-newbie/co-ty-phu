import { memo } from 'react';
import {
  Building2,
  Hammer,
  Home,
  Landmark,
  LockOpen,
  ShieldCheck,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  getHouseSellValue,
  getTokenOption,
  getUnmortgageCost,
  isBuyableTile,
} from '@shared/boardData';
import type {
  BoardTile,
  GameState,
  Player,
  PropertyOwnershipState,
} from '@shared/types';
import { TokenVectorIcon } from './TokenVectorIcon';

export interface PropertyManagementCallbacks {
  onBuildHouse: (tileId: number) => void;
  onSellHouse: (tileId: number) => void;
  onMortgage: (tileId: number) => void;
  onUnmortgage: (tileId: number) => void;
}

interface TitleDeedModalProps {
  tile: BoardTile;
  ownership?: PropertyOwnershipState;
  owner?: Player;
  currentPlayer: Player | null;
  game: GameState;
  isMyTurn: boolean;
  isConnected: boolean;
  management: PropertyManagementCallbacks;
  onClose: () => void;
}

export const TitleDeedModal = memo(function TitleDeedModal({
  tile,
  ownership,
  owner,
  currentPlayer,
  game,
  isMyTurn,
  isConnected,
  management,
  onClose,
}: TitleDeedModalProps) {
  const allProperties = game.properties;
  const ownerToken = owner ? getTokenOption(owner.tokenId) : null;
  const isOwnerMe = Boolean(currentPlayer && owner && owner.id === currentPlayer.id);
  const isDebtorMe = Boolean(
    currentPlayer &&
      game.turnPhase === 'DEBT_RESOLUTION' &&
      game.debt?.debtorId === currentPlayer.id
  );

  const canManageNormal =
    isOwnerMe &&
    isMyTurn &&
    isConnected &&
    (game.turnPhase === 'WAITING_ROLL' || game.turnPhase === 'END_TURN');
  const canLiquidate =
    isOwnerMe &&
    isConnected &&
    (canManageNormal ||
      isDebtorMe ||
      (isMyTurn && game.turnPhase === 'DECISION_BUY'));

  const groupTiles =
    tile.type === 'property' ? getColorGroupTiles(tile.colorGroup) : [];
  const ownsFullGroup =
    tile.type === 'property' && owner
      ? groupTiles.every((t) => allProperties[t.id]?.ownerId === owner.id)
      : false;
  const anyMortgagedInGroup =
    tile.type === 'property'
      ? groupTiles.some((t) => allProperties[t.id]?.isMortgaged)
      : false;
  const anyHouseInGroup =
    tile.type === 'property'
      ? groupTiles.some((t) => (allProperties[t.id]?.houses ?? 0) > 0)
      : false;

  const minHousesInGroup =
    tile.type === 'property' && ownsFullGroup
      ? Math.min(...groupTiles.map((t) => allProperties[t.id]?.houses ?? 0))
      : 0;
  const maxHousesInGroup =
    tile.type === 'property' && ownsFullGroup
      ? Math.max(...groupTiles.map((t) => allProperties[t.id]?.houses ?? 0))
      : 0;

  const currentHouses = ownership?.houses ?? 0;
  const canBuildHere =
    tile.type === 'property' &&
    canManageNormal &&
    ownsFullGroup &&
    !anyMortgagedInGroup &&
    currentHouses < 5 &&
    currentHouses === minHousesInGroup &&
    (currentPlayer?.money ?? 0) >= tile.houseCost;

  const buildDisabledReason =
    tile.type !== 'property'
      ? ''
      : !ownsFullGroup
        ? 'Cần sở hữu trọn bộ màu để xây nhà'
        : anyMortgagedInGroup
          ? 'Có ô trong nhóm đang thế chấp'
          : currentHouses >= 5
            ? 'Đã đạt cấp Khách sạn tối đa'
            : currentHouses > minHousesInGroup
              ? 'Luật xây đều: xây ô ít nhà hơn trước'
              : (currentPlayer?.money ?? 0) < tile.houseCost
                ? `Cần ${tile.houseCost}tr để xây`
                : !canManageNormal
                  ? 'Chỉ xây trong lượt của bạn'
                  : '';

  const canSellHere =
    tile.type === 'property' &&
    isOwnerMe &&
    isConnected &&
    (canManageNormal || isDebtorMe) &&
    currentHouses > 0 &&
    currentHouses === maxHousesInGroup;

  const canMortgageHere =
    isBuyableTile(tile) &&
    canLiquidate &&
    ownership &&
    !ownership.isMortgaged &&
    (tile.type !== 'property' || !anyHouseInGroup);

  const unmortgageCost = isBuyableTile(tile) ? getUnmortgageCost(tile) : 0;
  const canUnmortgageHere =
    isBuyableTile(tile) &&
    canManageNormal &&
    ownership?.isMortgaged &&
    (currentPlayer?.money ?? 0) >= unmortgageCost;

  const ownedStationsCount =
    tile.type === 'station' && owner
      ? [5, 15, 25, 35].filter(
          (id) =>
            allProperties[id]?.ownerId === owner.id &&
            !allProperties[id]?.isMortgaged
        ).length
      : 0;

  const ownedUtilitiesCount =
    tile.type === 'utility' && owner
      ? [12, 28].filter(
          (id) =>
            allProperties[id]?.ownerId === owner.id &&
            !allProperties[id]?.isMortgaged
        ).length
      : 0;

  const headerBg =
    tile.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].hex
      : tile.type === 'station'
        ? '#334155'
        : tile.type === 'utility'
          ? '#0284C7'
          : tile.type === 'chance'
            ? '#D97706'
            : tile.type === 'community_chest'
              ? '#0284C7'
              : tile.type === 'tax'
                ? '#BE123C'
                : '#4F46E5';

  const headerText =
    tile.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].textHex
      : '#FFFFFF';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Sổ đỏ ${tile.name}`}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-white/15 overflow-hidden flex flex-col max-h-[90dvh] animate-sheet-up sm:animate-card-reveal text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Sổ Đỏ */}
        <div
          className="px-5 pt-3 pb-4 sm:py-4 relative shrink-0"
          style={{ backgroundColor: headerBg, color: headerText }}
        >
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/35 mx-auto mb-2.5" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng sổ đỏ"
            className="absolute top-3 right-3 z-10 min-w-[44px] min-h-[44px] rounded-full bg-black/20 hover:bg-black/35 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="text-[11px] font-bold uppercase tracking-widest opacity-85 pr-12">
            {tile.type === 'property'
              ? `SỔ ĐỎ • NHÓM ${COLOR_GROUP_META[tile.colorGroup].name.toUpperCase()}`
              : tile.type === 'station'
                ? 'SỔ ĐỎ • BẾN XE LIÊN TỈNH'
                : tile.type === 'utility'
                  ? 'SỔ ĐỎ • CÔNG TY TIỆN ÍCH'
                  : `THÔNG TIN Ô #${tile.id}`}
          </div>
          <h3 className="text-xl font-extrabold mt-0.5 pr-12 leading-tight">
            {tile.name}
          </h3>
          <div className="text-xs opacity-90 mt-1 flex items-center gap-2 flex-wrap">
            <span>Ô #{tile.id}</span>
            {tile.region && (
              <>
                <span>•</span>
                <span>{tile.region}</span>
              </>
            )}
            {ownership && tile.type === 'property' && ownership.houses > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-black/25 text-[11px] font-bold">
                {ownership.houses === 5
                  ? '1 Khách sạn'
                  : `${ownership.houses} Nhà`}
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 pb-safe space-y-3.5 overflow-y-auto overscroll-contain custom-scrollbar flex-1">
          {isBuyableTile(tile) && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-800/70 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-slate-400">
                Chủ sở hữu
              </span>
              {owner && ownerToken ? (
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-white border border-white/25"
                    style={{ backgroundColor: ownerToken.color }}
                  >
                    <TokenVectorIcon tokenId={owner.tokenId} className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-sm font-bold text-white">
                    {owner.name}
                  </span>
                  {ownership?.isMortgaged && (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-rose-500/25 text-rose-300 border border-rose-400/40">
                      ĐÃ THẾ CHẤP
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs font-bold text-emerald-300 bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 rounded-full">
                  Chưa có chủ — Có thể mua
                </span>
              )}
            </div>
          )}

          {isOwnerMe && isBuyableTile(tile) && ownership && (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                Quản lý tài sản của bạn
              </div>

              {tile.type === 'property' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canBuildHere}
                    onClick={() => management.onBuildHouse(tile.id)}
                    title={buildDisabledReason}
                    className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Hammer className="w-3.5 h-3.5 shrink-0" />
                    {currentHouses === 4
                      ? `Lên Khách sạn (${tile.houseCost}tr)`
                      : `Xây nhà (${tile.houseCost}tr)`}
                  </button>

                  <button
                    type="button"
                    disabled={!canSellHere}
                    onClick={() => management.onSellHouse(tile.id)}
                    className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                    {currentHouses === 5
                      ? `Bán K.Sạn (+${getHouseSellValue(tile)}tr)`
                      : `Bán nhà (+${getHouseSellValue(tile)}tr)`}
                  </button>
                </div>
              )}

              {tile.type === 'property' && buildDisabledReason && currentHouses < 5 && (
                <p className="text-[11px] text-slate-400">{buildDisabledReason}</p>
              )}

              {!ownership.isMortgaged ? (
                <button
                  type="button"
                  disabled={!canMortgageHere}
                  onClick={() => management.onMortgage(tile.id)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 disabled:opacity-35 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Landmark className="w-3.5 h-3.5" />
                  Thế chấp đất (+{tile.mortgageValue}tr — 50% giá mua)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canUnmortgageHere}
                  onClick={() => management.onUnmortgage(tile.id)}
                  className="w-full min-h-[44px] py-2 px-3 rounded-xl text-xs font-extrabold text-white bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  Chuộc lại đất (-{unmortgageCost}tr — 55% giá mua)
                </button>
              )}
            </div>
          )}

          {tile.type === 'property' && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-2">
                  <div className="text-[11px] font-medium text-amber-300">
                    Giá mua
                  </div>
                  <div className="text-sm font-extrabold font-mono-pin text-white">
                    {formatMoney(tile.price, true)}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-2">
                  <div className="text-[11px] font-medium text-emerald-300">
                    Xây mỗi nhà
                  </div>
                  <div className="text-sm font-extrabold font-mono-pin text-white">
                    {formatMoney(tile.houseCost, true)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-800/80 border border-white/10 p-2">
                  <div className="text-[11px] font-medium text-slate-400">
                    Thế chấp / Chuộc
                  </div>
                  <div className="text-xs font-extrabold font-mono-pin text-slate-100 mt-0.5">
                    {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 overflow-hidden bg-slate-950/45">
                <div className="bg-slate-800/80 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 flex justify-between">
                  <span>Cấp độ công trình</span>
                  <span>Tiền thuê</span>
                </div>
                <div className="divide-y divide-white/10 text-sm">
                  <div
                    className={`px-3.5 py-1.5 flex justify-between items-center ${
                      ownership &&
                      !ownership.isMortgaged &&
                      ownership.houses === 0 &&
                      !ownsFullGroup
                        ? 'bg-emerald-500/15 font-bold text-emerald-300'
                        : 'text-slate-300'
                    }`}
                  >
                    <span>Đất trống</span>
                    <span className="font-bold font-mono-pin">{formatMoney(tile.rent[0])}</span>
                  </div>
                  <div
                    className={`px-3.5 py-1.5 flex justify-between items-center ${
                      ownership &&
                      !ownership.isMortgaged &&
                      ownership.houses === 0 &&
                      ownsFullGroup
                        ? 'bg-amber-500/15 font-bold text-amber-300'
                        : 'text-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                      Đủ bộ màu (chưa xây nhà) ×2
                    </span>
                    <span className="font-bold font-mono-pin text-amber-300">
                      {formatMoney(tile.rent[0] * 2)}
                    </span>
                  </div>
                  {[1, 2, 3, 4].map((houses) => (
                    <div
                      key={houses}
                      className={`px-3.5 py-1.5 flex justify-between items-center ${
                        ownership?.houses === houses
                          ? 'bg-emerald-500/15 font-bold text-emerald-300'
                          : 'text-slate-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Home className="w-3.5 h-3.5 text-emerald-400" />
                        Với {houses} nhà
                      </span>
                      <span className="font-bold font-mono-pin">
                        {formatMoney(tile.rent[houses])}
                      </span>
                    </div>
                  ))}
                  <div
                    className={`px-3.5 py-2 flex justify-between items-center ${
                      ownership?.houses === 5
                        ? 'bg-rose-500/20 font-bold text-rose-200'
                        : 'text-slate-200 bg-slate-900/50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Building2 className="w-4 h-4 text-rose-400" />
                      Khách sạn
                    </span>
                    <span className="font-extrabold font-mono-pin text-rose-400">
                      {formatMoney(tile.rent[5])}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}

          {tile.type === 'station' && (
            <>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-2.5">
                  <div className="text-[11px] font-medium text-amber-300">Giá mua</div>
                  <div className="text-sm font-extrabold font-mono-pin text-white">
                    {formatMoney(tile.price)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-800/80 border border-white/10 p-2.5">
                  <div className="text-[11px] font-medium text-slate-400">Thế chấp / Chuộc</div>
                  <div className="text-sm font-extrabold font-mono-pin text-slate-100">
                    {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 divide-y divide-white/10 text-sm overflow-hidden bg-slate-950/45">
                {tile.rentByOwned.map((rent, idx) => {
                  const count = idx + 1;
                  const isActive = ownedStationsCount === count;
                  return (
                    <div
                      key={count}
                      className={`px-3.5 py-2 flex justify-between ${
                        isActive
                          ? 'bg-emerald-500/15 font-bold text-emerald-300'
                          : 'text-slate-300'
                      }`}
                    >
                      <span>Sở hữu {count} Bến xe</span>
                      <span className="font-bold font-mono-pin">{formatMoney(rent)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tile.type === 'utility' && (
            <>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-2.5">
                  <div className="text-[11px] font-medium text-amber-300">Giá mua</div>
                  <div className="text-sm font-extrabold font-mono-pin text-white">
                    {formatMoney(tile.price)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-800/80 border border-white/10 p-2.5">
                  <div className="text-[11px] font-medium text-slate-400">Thế chấp / Chuộc</div>
                  <div className="text-sm font-extrabold font-mono-pin text-slate-100">
                    {tile.mortgageValue}tr / {getUnmortgageCost(tile)}tr
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 divide-y divide-white/10 text-sm overflow-hidden bg-slate-950/45">
                <div
                  className={`px-3.5 py-2 flex justify-between ${
                    ownedUtilitiesCount === 1
                      ? 'bg-emerald-500/15 font-bold text-emerald-300'
                      : 'text-slate-300'
                  }`}
                >
                  <span>Sở hữu 1 Công ty (Điện hoặc Nước)</span>
                  <span className="font-bold">4× điểm xúc xắc</span>
                </div>
                <div
                  className={`px-3.5 py-2 flex justify-between ${
                    ownedUtilitiesCount === 2
                      ? 'bg-emerald-500/15 font-bold text-emerald-300'
                      : 'text-slate-300'
                  }`}
                >
                  <span>Sở hữu cả 2 Công ty (Điện & Nước)</span>
                  <span className="font-bold">10× điểm xúc xắc</span>
                </div>
              </div>
            </>
          )}

          {!isBuyableTile(tile) && (
            <div className="rounded-xl bg-slate-800/70 border border-white/10 p-4 text-sm text-slate-300 leading-relaxed">
              {tile.description ?? 'Ô sự kiện đặc biệt trên bàn cờ Cờ Tỷ Phú.'}
              {tile.type === 'tax' && (
                <div className="mt-2 font-extrabold text-rose-400">
                  Mức thuế phải nộp: {formatMoney(tile.taxAmount)}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-white text-sm font-bold transition cursor-pointer"
          >
            Đóng Sổ Đỏ
          </button>
        </div>
      </div>
    </div>
  );
});
