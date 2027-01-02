import { Crown, LogOut, RotateCcw, Timer, Trophy, Zap } from 'lucide-react';
import {
  calculatePlayerNetWorth,
  formatMoney,
  getTokenOption,
} from '@shared/boardData';
import type { GameRoom } from '@shared/types';
import { TokenVectorIcon } from './TokenVectorIcon';

interface VictoryModalProps {
  room: GameRoom;
  currentPlayerId: string;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

export function VictoryModal({
  room,
  currentPlayerId,
  onPlayAgain,
  onLeaveRoom,
}: VictoryModalProps) {
  const game = room.gameState;
  if (!game) return null;

  const me = room.players.find((p) => p.id === currentPlayerId);
  const winner = game.winnerId
    ? room.players.find((p) => p.id === game.winnerId) ?? null
    : null;
  const winnerToken = winner ? getTokenOption(winner.tokenId) : null;

  const rankings = [...room.players]
    .map((player) => ({
      player,
      stats: calculatePlayerNetWorth(player, game.properties),
    }))
    .sort((a, b) => {
      if (a.player.id === game.winnerId) return -1;
      if (b.player.id === game.winnerId) return 1;
      if (a.player.isBankrupt !== b.player.isBankrupt) {
        return a.player.isBankrupt ? 1 : -1;
      }
      return b.stats.totalNetWorth - a.stats.totalNetWorth;
    });

  return (
    <div
      data-testid="victory-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tổng kết chiến thắng"
    >
      <div className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-slate-900/95 backdrop-blur-xl shadow-2xl border-t sm:border border-indigo-400/40 overflow-hidden flex flex-col max-h-[92dvh] animate-sheet-up sm:animate-card-reveal text-slate-100">
        {/* Hero Banner */}
        <div className="px-6 pt-3 pb-6 sm:py-6 bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 border-b border-white/10 text-white text-center relative overflow-hidden shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-3" />
          <div
            data-testid="victory-reason-badge"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-300 text-xs font-extrabold uppercase tracking-wider mb-3"
          >
            {game.finishReason === 'fast_rounds' ? (
              <>
                <Zap className="w-4 h-4" />
                HẾT {game.maxRounds ?? 20} VÒNG CHƠI NHANH • XẾP HẠNG TÀI SẢN
              </>
            ) : game.finishReason === 'fast_time' ? (
              <>
                <Timer className="w-4 h-4" />
                HẾT 15 PHÚT CHƠI NHANH • XẾP HẠNG TÀI SẢN
              </>
            ) : (
              <>
                <Trophy className="w-4 h-4" />
                VÁN ĐẤU KẾT THÚC • LƯỢT #{game.turnNumber}
              </>
            )}
          </div>

          {winner && winnerToken ? (
            <>
              <div
                className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center text-white shadow-xl border-2 border-amber-300 mb-3"
                style={{
                  backgroundColor: winnerToken.color,
                  boxShadow: `0 0 28px ${winnerToken.color}88`,
                }}
              >
                <TokenVectorIcon tokenId={winner.tokenId} className="w-8 h-8" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-amber-300">
                {winner.name} là Tân Tỷ Phú!
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                Tổng giá trị tài sản ròng:{' '}
                <strong className="text-emerald-400 font-mono-pin">
                  {formatMoney(
                    calculatePlayerNetWorth(winner, game.properties).totalNetWorth
                  )}
                </strong>
              </p>
            </>
          ) : (
            <h2 className="text-2xl font-extrabold">Ván đấu đã kết thúc</h2>
          )}
        </div>

        {/* Bảng Tổng kết tài sản */}
        <div className="p-5 pb-safe space-y-4 overflow-y-auto overscroll-contain custom-scrollbar flex-1">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Bảng Tổng Kết Tài Sản Toàn Phòng
          </h3>

          <div className="space-y-2">
            {rankings.map(({ player, stats }, index) => {
              const token = getTokenOption(player.tokenId);
              const isWinner = player.id === game.winnerId;
              return (
                <div
                  key={player.id}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isWinner
                      ? 'bg-amber-500/15 border-amber-400/50'
                      : 'bg-slate-800/60 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-pin text-sm font-extrabold text-slate-400 w-6">
                      #{index + 1}
                    </span>
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white border border-white/25 shrink-0"
                      style={{ backgroundColor: token.color }}
                    >
                      <TokenVectorIcon tokenId={player.tokenId} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-white">
                          {player.name}
                        </span>
                        {player.isBot && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-violet-600 text-white">
                            BOT
                          </span>
                        )}
                        {isWinner && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                            <Crown className="w-3 h-3" />
                            Vô địch
                          </span>
                        )}
                        {player.isBankrupt && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-300">
                            Phá sản
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Tiền mặt:{' '}
                        <strong className="text-slate-200 font-mono-pin">
                          {formatMoney(stats.cash, true)}
                        </strong>{' '}
                        • Đất & nhà:{' '}
                        <strong className="text-sky-300 font-mono-pin">
                          {formatMoney(
                            stats.propertyValue + stats.buildingsValue,
                            true
                          )}
                        </strong>{' '}
                        ({stats.propertyCount} sổ đỏ, {stats.housesCount}N/{stats.hotelsCount}KS)
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase font-bold text-slate-400">
                      Tổng tài sản
                    </div>
                    <div className="font-mono-pin text-base font-extrabold text-emerald-400">
                      {formatMoney(stats.totalNetWorth)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-white/10">
            {me?.isHost ? (
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex-1 min-h-[48px] py-3 px-5 rounded-xl font-extrabold text-sm text-white bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 shadow-lg transition inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Quay lại phòng chờ (Chơi ván mới)
              </button>
            ) : (
              <div className="flex-1 py-3 px-4 rounded-xl bg-slate-800/80 border border-white/10 text-slate-300 text-xs sm:text-sm font-medium text-center">
                Chờ chủ phòng mở ván mới hoặc nhấn Rời phòng
              </div>
            )}

            <button
              type="button"
              onClick={onLeaveRoom}
              className="min-h-[48px] py-3 px-5 rounded-xl font-bold text-sm text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 transition inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Rời phòng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
