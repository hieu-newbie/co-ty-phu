import { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Handshake, X } from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  isBuyableTile,
} from '@shared/boardData';
import type { GameState, Player, TradeOffer } from '@shared/types';
import { TokenVectorIcon } from './TokenVectorIcon';

export interface TradeDraftPayload {
  toPlayerId: string;
  offeredTileIds: number[];
  offeredMoney: number;
  offeredJailCards: number;
  requestedTileIds: number[];
  requestedMoney: number;
  requestedJailCards: number;
}

interface TradeCreateModalProps {
  me: Player;
  players: Player[];
  game: GameState;
  isConnected: boolean;
  initialPartnerId?: string;
  onSubmitTrade: (draft: TradeDraftPayload) => void;
  onClose: () => void;
}

function isTileHouseFree(game: GameState, tileId: number): boolean {
  const tile = BOARD_TILES[tileId];
  if (!tile || !isBuyableTile(tile)) return false;
  if (tile.type !== 'property') return true;
  return getColorGroupTiles(tile.colorGroup).every(
    (t) => (game.properties[t.id]?.houses ?? 0) === 0
  );
}

export function TradeCreateModal({
  me,
  players,
  game,
  isConnected,
  initialPartnerId,
  onSubmitTrade,
  onClose,
}: TradeCreateModalProps) {
  const partners = useMemo(
    () => players.filter((p) => p.id !== me.id && !p.isBankrupt),
    [players, me.id]
  );

  const [partnerId, setPartnerId] = useState<string>(
    initialPartnerId && partners.some((p) => p.id === initialPartnerId)
      ? initialPartnerId
      : (partners[0]?.id ?? '')
  );
  const [offeredTiles, setOfferedTiles] = useState<number[]>([]);
  const [requestedTiles, setRequestedTiles] = useState<number[]>([]);
  const [offeredMoney, setOfferedMoney] = useState<number>(0);
  const [requestedMoney, setRequestedMoney] = useState<number>(0);
  const [offeredJailCards, setOfferedJailCards] = useState<number>(0);
  const [requestedJailCards, setRequestedJailCards] = useState<number>(0);

  const partner = partners.find((p) => p.id === partnerId) ?? partners[0] ?? null;

  const myTradeableTiles = useMemo(
    () =>
      Object.values(game.properties)
        .filter((p) => p.ownerId === me.id && isTileHouseFree(game, p.tileId))
        .map((p) => p.tileId),
    [game, me.id]
  );

  const partnerTradeableTiles = useMemo(
    () =>
      partner
        ? Object.values(game.properties)
            .filter(
              (p) => p.ownerId === partner.id && isTileHouseFree(game, p.tileId)
            )
            .map((p) => p.tileId)
        : [],
    [game, partner]
  );

  const toggleItem = (list: number[], id: number, setter: (v: number[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSelectPartner = (id: string) => {
    setPartnerId(id);
    setRequestedTiles([]);
    setRequestedMoney(0);
    setRequestedJailCards(0);
  };

  const maxMyCash = Math.max(0, me.money);
  const maxPartnerCash = Math.max(0, partner?.money ?? 0);

  const hasContent =
    offeredTiles.length > 0 ||
    requestedTiles.length > 0 ||
    offeredMoney > 0 ||
    requestedMoney > 0 ||
    offeredJailCards > 0 ||
    requestedJailCards > 0;

  const handleSubmit = () => {
    if (!partner || !hasContent) return;
    onSubmitTrade({
      toPlayerId: partner.id,
      offeredTileIds: offeredTiles,
      offeredMoney: Math.min(maxMyCash, Math.max(0, offeredMoney)),
      offeredJailCards: Math.min(me.getOutOfJailCards, Math.max(0, offeredJailCards)),
      requestedTileIds: requestedTiles,
      requestedMoney: Math.min(maxPartnerCash, Math.max(0, requestedMoney)),
      requestedJailCards: Math.min(
        partner.getOutOfJailCards,
        Math.max(0, requestedJailCards)
      ),
    });
    onClose();
  };

  const renderTileButton = (
    tileId: number,
    selected: boolean,
    onClick: () => void
  ) => {
    const tile = BOARD_TILES[tileId];
    const prop = game.properties[tileId];
    if (!tile) return null;
    const dotColor =
      tile.type === 'property'
        ? COLOR_GROUP_META[tile.colorGroup].hex
        : tile.type === 'station'
          ? '#64748B'
          : '#0EA5E9';
    return (
      <button
        key={tileId}
        type="button"
        onClick={onClick}
        className={`min-h-[44px] flex items-center justify-between gap-2 w-full px-3 py-2 rounded-xl border text-left text-xs font-semibold transition cursor-pointer ${
          selected
            ? 'bg-indigo-500/25 border-indigo-400 text-white shadow-sm'
            : 'bg-slate-900/70 border-white/10 hover:border-white/25 text-slate-300'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: dotColor }}
          />
          <span className="truncate">{tile.name}</span>
          {prop?.isMortgaged && (
            <span className="text-[9px] font-extrabold px-1 rounded bg-rose-500/25 text-rose-300 shrink-0">
              THẾ CHẤP
            </span>
          )}
        </span>
        {selected && <Check className="w-3.5 h-3.5 text-indigo-300 shrink-0" />}
      </button>
    );
  };

  return (
    <div
      data-testid="trade-create-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tạo đề nghị giao dịch"
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-white/15 overflow-hidden flex flex-col max-h-[92dvh] animate-sheet-up sm:animate-card-reveal text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-4 sm:py-4 bg-gradient-to-r from-indigo-950/90 via-slate-900 to-cyan-950/80 border-b border-white/10 text-white shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                <Handshake className="w-5 h-5 text-cyan-400" />
                Giao dịch & Trao đổi Tài sản
              </h2>
              <p className="text-xs text-slate-300">
                Chỉ được trao đổi các ô đất chưa xây nhà trên toàn nhóm màu
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng giao dịch"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 pb-safe overflow-y-auto overscroll-contain custom-scrollbar space-y-4 flex-1">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Chọn người chơi muốn giao dịch
            </label>
            <div className="flex flex-wrap gap-2">
              {partners.map((p) => {
                const active = p.id === partner?.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPartner(p.id)}
                    className={`min-h-[44px] inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-indigo-500/25 border-indigo-400 text-white'
                        : 'bg-slate-800/70 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md inline-flex items-center justify-center text-white"
                      style={{ backgroundColor: p.color }}
                    >
                      <TokenVectorIcon tokenId={p.tokenId} className="w-3 h-3" />
                    </span>
                    <span>{p.name}</span>
                    {p.isBot && (
                      <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-violet-600 text-white">
                        BOT
                      </span>
                    )}
                    <span className="font-mono-pin text-emerald-400">
                      ({formatMoney(p.money, true)})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {partner && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Cột Bạn đưa */}
              <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-emerald-300">
                    Bạn đưa ({me.name})
                  </span>
                  <span className="text-xs font-mono-pin font-bold text-slate-300">
                    Có: {formatMoney(maxMyCash, true)}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Tiền mặt (triệu)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={maxMyCash}
                    step={10}
                    value={offeredMoney}
                    onChange={(e) =>
                      setOfferedMoney(
                        Math.min(maxMyCash, Math.max(0, Number(e.target.value) || 0))
                      )
                    }
                    data-testid="trade-offer-money"
                    className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm font-mono-pin font-bold text-white focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                {me.getOutOfJailCards > 0 && (
                  <div className="flex items-center justify-between text-xs bg-slate-900/70 px-3 py-2 rounded-xl border border-white/10">
                    <span className="font-semibold text-slate-200">
                      Thẻ Ra Tù (có {me.getOutOfJailCards})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={me.getOutOfJailCards}
                      value={offeredJailCards}
                      onChange={(e) =>
                        setOfferedJailCards(
                          Math.min(
                            me.getOutOfJailCards,
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        )
                      }
                      className="w-16 rounded-lg border border-white/15 bg-slate-950 px-2 py-1 text-center font-bold text-white"
                    />
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-bold text-slate-300 mb-1.5">
                    Sổ đỏ của bạn ({myTradeableTiles.length} ô khả dụng)
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                    {myTradeableTiles.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">
                        Không có ô đất nào khả dụng
                      </p>
                    ) : (
                      myTradeableTiles.map((tid) =>
                        renderTileButton(tid, offeredTiles.includes(tid), () =>
                          toggleItem(offeredTiles, tid, setOfferedTiles)
                        )
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Cột Bạn nhận */}
              <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-amber-300">
                    Bạn yêu cầu ({partner.name})
                  </span>
                  <span className="text-xs font-mono-pin font-bold text-slate-300">
                    Có: {formatMoney(maxPartnerCash, true)}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Tiền mặt (triệu)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={maxPartnerCash}
                    step={10}
                    value={requestedMoney}
                    onChange={(e) =>
                      setRequestedMoney(
                        Math.min(
                          maxPartnerCash,
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      )
                    }
                    data-testid="trade-request-money"
                    className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm font-mono-pin font-bold text-white focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                {partner.getOutOfJailCards > 0 && (
                  <div className="flex items-center justify-between text-xs bg-slate-900/70 px-3 py-2 rounded-xl border border-white/10">
                    <span className="font-semibold text-slate-200">
                      Thẻ Ra Tù (có {partner.getOutOfJailCards})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={partner.getOutOfJailCards}
                      value={requestedJailCards}
                      onChange={(e) =>
                        setRequestedJailCards(
                          Math.min(
                            partner.getOutOfJailCards,
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        )
                      }
                      className="w-16 rounded-lg border border-white/15 bg-slate-950 px-2 py-1 text-center font-bold text-white"
                    />
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-bold text-slate-300 mb-1.5">
                    Sổ đỏ của {partner.name} ({partnerTradeableTiles.length} ô)
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                    {partnerTradeableTiles.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">
                        Đối phương chưa có ô đất khả dụng
                      </p>
                    ) : (
                      partnerTradeableTiles.map((tid) =>
                        renderTileButton(tid, requestedTiles.includes(tid), () =>
                          toggleItem(requestedTiles, tid, setRequestedTiles)
                        )
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold text-slate-300 bg-white/10 hover:bg-white/15 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              data-testid="trade-send-btn"
              disabled={!isConnected || !partner || !hasContent}
              onClick={handleSubmit}
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-extrabold text-white bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed shadow-lg transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Gửi đề nghị giao dịch
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface TradeIncomingModalProps {
  trade: TradeOffer;
  fromPlayer: Player;
  toPlayer: Player;
  isConnected: boolean;
  onRespond: (tradeId: string, accept: boolean) => void;
}

export function TradeIncomingModal({
  trade,
  fromPlayer,
  toPlayer,
  isConnected,
  onRespond,
}: TradeIncomingModalProps) {
  const renderAssetSummary = (
    tileIds: number[],
    money: number,
    jailCards: number
  ) => {
    const isEmpty = tileIds.length === 0 && money === 0 && jailCards === 0;
    if (isEmpty) {
      return <p className="text-xs text-slate-500 italic">Không có tài sản</p>;
    }
    return (
      <div className="space-y-1.5">
        {money > 0 && (
          <div className="text-sm font-extrabold text-emerald-400 font-mono-pin">
            +{formatMoney(money)}
          </div>
        )}
        {jailCards > 0 && (
          <div className="text-xs font-bold text-sky-300">
            {jailCards} Thẻ Ra Tù Miễn Phí
          </div>
        )}
        {tileIds.map((tid) => {
          const tile = BOARD_TILES[tid];
          if (!tile) return null;
          const dotColor =
            tile.type === 'property'
              ? COLOR_GROUP_META[tile.colorGroup].hex
              : tile.type === 'station'
                ? '#64748B'
                : '#0EA5E9';
          return (
            <div
              key={tid}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-100 bg-slate-900/80 px-2.5 py-1.5 rounded-lg border border-white/10"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
              />
              <span>{tile.name}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      data-testid="trade-incoming-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Đề nghị giao dịch"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-indigo-400/35 overflow-hidden flex flex-col max-h-[90dvh] animate-sheet-up sm:animate-card-reveal text-slate-100">
        <div className="px-5 pt-3 pb-4 sm:py-4 bg-gradient-to-r from-indigo-950 via-slate-900 to-cyan-950 border-b border-white/10 text-white shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5" />
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-cyan-300">
            <Handshake className="w-4 h-4" />
            ĐỀ NGHỊ GIAO DỊCH MỚI
          </div>
          <h2 className="text-lg font-extrabold mt-0.5">
            {fromPlayer.name} muốn trao đổi với {toPlayer.name}
          </h2>
        </div>

        <div className="p-5 pb-safe space-y-4 overflow-y-auto overscroll-contain custom-scrollbar flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 p-3.5 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                Bạn sẽ NHẬN ĐƯỢC
              </div>
              {renderAssetSummary(
                trade.offeredTileIds,
                trade.offeredMoney,
                trade.offeredJailCards
              )}
            </div>

            <div className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-3.5 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-rose-300">
                Bạn sẽ ĐƯA ĐI
              </div>
              {renderAssetSummary(
                trade.requestedTileIds,
                trade.requestedMoney,
                trade.requestedJailCards
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              data-testid="trade-accept-btn"
              disabled={!isConnected}
              onClick={() => onRespond(trade.id, true)}
              className="min-h-[44px] py-3 px-4 rounded-xl font-extrabold text-sm text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 shadow-lg transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              Chấp nhận
            </button>
            <button
              type="button"
              data-testid="trade-reject-btn"
              disabled={!isConnected}
              onClick={() => onRespond(trade.id, false)}
              className="min-h-[44px] py-3 px-4 rounded-xl font-extrabold text-sm text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              Từ chối
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
