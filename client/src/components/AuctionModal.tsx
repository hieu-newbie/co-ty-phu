import { useEffect, useState } from 'react';
import { Clock, Crown, Flag, Gavel } from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
} from '@shared/boardData';
import type { AuctionState, Player } from '@shared/types';
import { TokenVectorIcon } from './TokenVectorIcon';

interface AuctionModalProps {
  auction: AuctionState;
  players: Player[];
  currentPlayerId: string;
  isConnected: boolean;
  onBid: (amount: number) => void;
  onPass: () => void;
}

export function AuctionModal({
  auction,
  players,
  currentPlayerId,
  isConnected,
  onBid,
  onPass,
}: AuctionModalProps) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, auction.endsAt - auction.serverNow)
  );

  useEffect(() => {
    const clockOffset = Date.now() - auction.serverNow;
    const update = () => {
      const serverEstimatedNow = Date.now() - clockOffset;
      setRemainingMs(Math.max(0, auction.endsAt - serverEstimatedNow));
    };
    update();
    const interval = setInterval(update, 150);
    return () => clearInterval(interval);
  }, [auction.auctionId, auction.endsAt, auction.serverNow]);

  const tile = BOARD_TILES[auction.tileId];
  const me = players.find((p) => p.id === currentPlayerId);
  const highestBidder = auction.highestBidderId
    ? players.find((p) => p.id === auction.highestBidderId)
    : null;

  const hasPassed = auction.passedPlayerIds.includes(currentPlayerId);
  const isHighestBidder = auction.highestBidderId === currentPlayerId;
  const isBankrupt = Boolean(me?.isBankrupt);
  const canInteract = isConnected && !hasPassed && !isBankrupt && remainingMs > 0;

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const progressPct = Math.min(
    100,
    Math.max(0, (remainingMs / Math.max(1000, auction.durationMs)) * 100)
  );

  const headerBg =
    tile?.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].hex
      : tile?.type === 'station'
        ? '#334155'
        : '#0284C7';
  const headerText =
    tile?.type === 'property'
      ? COLOR_GROUP_META[tile.colorGroup].textHex
      : '#FFFFFF';

  const quickIncrements = [10, 50, 100];

  return (
    <div
      data-testid="auction-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Phiên đấu giá trực tiếp"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-white/15 overflow-hidden flex flex-col max-h-[92dvh] animate-sheet-up sm:animate-card-reveal text-slate-100">
        {/* Header */}
        <div
          className="px-5 pt-3 pb-4 sm:py-4 shrink-0"
          style={{ backgroundColor: headerBg, color: headerText }}
        >
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/35 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest opacity-90">
                <Gavel className="w-3.5 h-3.5" />
                ĐẤU GIÁ THỜI GIAN THỰC
              </div>
              <h2 className="text-xl font-extrabold leading-tight mt-0.5">
                {tile?.name ?? `Ô #${auction.tileId}`}
              </h2>
              <p className="text-xs opacity-90">
                Giá niêm yết gốc: <strong>{formatMoney(auction.originalPrice)}</strong>
              </p>
            </div>

            <div
              data-testid="auction-timer"
              className={`shrink-0 w-16 h-16 rounded-2xl flex flex-col items-center justify-center border-2 shadow-lg ${
                secondsLeft <= 3
                  ? 'bg-rose-600 text-white border-rose-200 animate-pulse'
                  : 'bg-slate-950/55 text-white border-white/35'
              }`}
            >
              <Clock className="w-3.5 h-3.5 opacity-85" />
              <span className="font-mono-pin text-2xl font-extrabold leading-none mt-0.5">
                {secondsLeft}s
              </span>
            </div>
          </div>
        </div>

        {/* Thanh tiến độ */}
        <div className="h-1.5 w-full bg-slate-800 overflow-hidden shrink-0">
          <div
            className={`h-full transition-all duration-150 ${
              secondsLeft <= 3
                ? 'bg-rose-500'
                : secondsLeft <= 6
                  ? 'bg-amber-400'
                  : 'bg-indigo-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-4 sm:p-5 pb-safe space-y-4 overflow-y-auto overscroll-contain custom-scrollbar flex-1">
          {/* Giá cao nhất */}
          <div className="rounded-2xl bg-slate-800/75 border border-indigo-400/30 p-4 text-center">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Giá cao nhất hiện tại
            </div>
            <div
              data-testid="auction-current-bid"
              className="font-mono-pin text-3xl sm:text-4xl font-black text-emerald-400 mt-1"
            >
              {auction.currentBid > 0
                ? formatMoney(auction.currentBid)
                : 'Chưa có giá'}
            </div>
            {highestBidder ? (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-white/15 text-xs font-bold text-white shadow-sm">
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                <span
                  className="w-4 h-4 rounded-full inline-flex items-center justify-center text-white"
                  style={{ backgroundColor: highestBidder.color }}
                >
                  <TokenVectorIcon tokenId={highestBidder.tokenId} className="w-2.5 h-2.5" />
                </span>
                <span>{highestBidder.name}</span>
                {isHighestBidder && (
                  <span className="text-indigo-300">(Bạn)</span>
                )}
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-400">
                Giá khởi điểm tối thiểu {auction.startingBid} triệu
              </p>
            )}
          </div>

          {/* Trạng thái người chơi */}
          <div className="flex flex-wrap gap-1.5 justify-center">
            {players
              .filter((p) => !p.isBankrupt)
              .map((p) => {
                const passed = auction.passedPlayerIds.includes(p.id);
                const leading = auction.highestBidderId === p.id;
                return (
                  <span
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                      leading
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                        : passed
                          ? 'bg-slate-900/50 text-slate-500 border-white/5 line-through'
                          : 'bg-slate-800/80 text-slate-200 border-white/10'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full inline-flex items-center justify-center text-white"
                      style={{ backgroundColor: p.color }}
                    >
                      <TokenVectorIcon tokenId={p.tokenId} className="w-2.5 h-2.5" />
                    </span>
                    <span>{p.name}</span>
                    {p.isBot && (
                      <span className="text-[9px] font-extrabold px-1 rounded bg-violet-600 text-white">
                        BOT
                      </span>
                    )}
                    {leading && <Crown className="w-3 h-3 text-amber-400" />}
                  </span>
                );
              })}
          </div>

          {/* Lịch sử trả giá */}
          {auction.bidHistory.length > 0 && (
            <div className="rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 max-h-24 overflow-y-auto custom-scrollbar space-y-1">
              {[...auction.bidHistory].reverse().map((bid, i) => (
                <div
                  key={`${bid.playerId}-${bid.amount}-${i}`}
                  className="flex justify-between text-xs text-slate-300"
                >
                  <span className="font-semibold">{bid.playerName}</span>
                  <span className="font-mono-pin font-bold text-emerald-400">
                    {formatMoney(bid.amount, true)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Điều khiển trả giá */}
          {me && !me.isBankrupt && (
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Số dư của bạn:{' '}
                  <strong className="text-emerald-400 font-mono-pin">
                    {formatMoney(me.money)}
                  </strong>
                </span>
                {hasPassed && (
                  <span className="font-bold text-rose-400">
                    Bạn đã rút lui khỏi phiên này
                  </span>
                )}
                {isHighestBidder && (
                  <span className="font-bold text-emerald-400">
                    Bạn đang dẫn đầu!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {quickIncrements.map((inc) => {
                  const targetAmount = auction.currentBid + inc;
                  const canBidThis =
                    canInteract && !isHighestBidder && me.money >= targetAmount;
                  return (
                    <button
                      key={inc}
                      type="button"
                      data-testid={`auction-bid-${inc}`}
                      disabled={!canBidThis}
                      onClick={() => onBid(targetAmount)}
                      className="min-h-[48px] py-2.5 px-2 rounded-xl font-extrabold text-xs sm:text-sm bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed shadow-lg transition flex flex-col items-center justify-center cursor-pointer"
                    >
                      <span>+{inc}tr</span>
                      <span className="text-[10px] opacity-90 font-mono-pin">
                        ({targetAmount}tr)
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="auction-pass-btn"
                disabled={!canInteract || isHighestBidder}
                onClick={onPass}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-sm text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 disabled:opacity-35 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                {isHighestBidder
                  ? 'Đang dẫn đầu (không thể rút lui)'
                  : hasPassed
                    ? 'Đã rút lui'
                    : 'Rút lui khỏi đấu giá'}
              </button>
            </div>
          )}

          {!me && (
            <div className="pt-2 border-t border-white/10 text-center text-xs font-bold text-sky-300">
              👁️ Đang xem (Khán giả) — theo dõi trực tiếp phiên đấu giá
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
