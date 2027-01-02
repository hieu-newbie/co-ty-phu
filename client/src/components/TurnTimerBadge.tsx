import { memo, useEffect, useRef, useState } from 'react';
import { Clock, Timer, Zap } from 'lucide-react';
import { soundEngine } from '../lib/sound';

interface TurnTimerBadgeProps {
  deadlineAt?: number | null;
  durationMs?: number | null;
  clockSyncedAt?: number;
  isMyTurn?: boolean;
  /** Bật âm thanh đếm ngược 5 giây cuối (chỉ bật ở 1 instance chính để tránh trùng) */
  enableWarningTick?: boolean;
  compact?: boolean;
}

/**
 * Thanh đếm ngược thời gian mỗi lượt độc lập bọc `React.memo`:
 * - Tự quản lý interval 250ms cục bộ nên việc đếm từng giây KHÔNG BAO GIỜ
 *   kéo theo re-render Bàn cờ 40 ô, Danh sách người chơi hay Chat.
 */
export const TurnTimerBadge = memo(function TurnTimerBadge({
  deadlineAt,
  durationMs,
  clockSyncedAt,
  isMyTurn = false,
  enableWarningTick = false,
  compact = false,
}: TurnTimerBadgeProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (!deadlineAt) return 0;
    const baseNow = clockSyncedAt ?? Date.now();
    return Math.max(0, deadlineAt - baseNow);
  });

  const lastTickSecRef = useRef<number | null>(null);

  useEffect(() => {
    if (!deadlineAt || !durationMs || durationMs <= 0) {
      setRemainingMs(0);
      lastTickSecRef.current = null;
      return;
    }

    // Bù lệch đồng hồ giữa máy khách và Chủ phòng dựa trên clockSyncedAt
    const clockOffset = clockSyncedAt ? Date.now() - clockSyncedAt : 0;

    const update = () => {
      const estimatedHostNow = Date.now() - clockOffset;
      const nextRemaining = Math.max(0, deadlineAt - estimatedHostNow);
      setRemainingMs(nextRemaining);

      if (enableWarningTick && isMyTurn && nextRemaining > 0) {
        const sec = Math.ceil(nextRemaining / 1000);
        if (sec <= 5 && sec !== lastTickSecRef.current) {
          lastTickSecRef.current = sec;
          soundEngine.playTimerTick();
        }
      }
    };

    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [deadlineAt, durationMs, clockSyncedAt, isMyTurn, enableWarningTick]);

  if (!deadlineAt || !durationMs || durationMs <= 0) return null;

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const pct = Math.min(100, Math.max(0, (remainingMs / durationMs) * 100));
  const isCritical = secondsLeft <= 5;
  const isWarning = !isCritical && secondsLeft <= 10;

  return (
    <div
      data-testid="turn-timer-badge"
      title={`Còn ${secondsLeft} giây cho lượt này (hết giờ hệ thống tự đánh giúp)`}
      className={`shrink-0 flex flex-col justify-center ${
        compact ? 'w-[54px] gap-0.5' : 'w-[66px] sm:w-[76px] gap-0.5'
      }`}
    >
      <div
        className={`flex items-center justify-end gap-0.5 font-mono-pin font-black leading-none ${
          compact ? 'text-[10px]' : 'text-[10.5px] sm:text-xs'
        } ${
          isCritical
            ? 'text-rose-400 animate-pulse'
            : isWarning
              ? 'text-amber-300'
              : 'text-emerald-300'
        }`}
      >
        <Clock className="w-3 h-3 shrink-0" />
        <span data-testid="turn-timer-seconds">{secondsLeft}s</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-800/95 overflow-hidden border border-white/10">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ease-linear ${
            isCritical
              ? 'bg-rose-500'
              : isWarning
                ? 'bg-amber-400'
                : 'bg-emerald-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
});

interface FastModeClockBadgeProps {
  roundNumber: number;
  maxRounds: number;
  gameEndsAt: number | null;
  clockSyncedAt?: number;
}

function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Badge hiển thị tiến độ Chế độ Chơi nhanh (`Vòng X/20 • MM:SS`) trên Topbar,
 * tự đếm thời gian độc lập mỗi giây mà không gây re-render component cha.
 */
export const FastModeClockBadge = memo(function FastModeClockBadge({
  roundNumber,
  maxRounds,
  gameEndsAt,
  clockSyncedAt,
}: FastModeClockBadgeProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (!gameEndsAt) return 0;
    const baseNow = clockSyncedAt ?? Date.now();
    return Math.max(0, gameEndsAt - baseNow);
  });

  useEffect(() => {
    if (!gameEndsAt) return;
    const clockOffset = clockSyncedAt ? Date.now() - clockSyncedAt : 0;
    const update = () => {
      const estimatedHostNow = Date.now() - clockOffset;
      setRemainingMs(Math.max(0, gameEndsAt - estimatedHostNow));
    };
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [gameEndsAt, clockSyncedAt]);

  const isLowTime = gameEndsAt !== null && remainingMs <= 120_000;

  return (
    <span
      data-testid="fast-mode-badge"
      title={`Chế độ Chơi nhanh: tối đa ${maxRounds} vòng hoặc 15 phút — hết giới hạn tự tính tổng tài sản xếp hạng`}
      className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap font-mono-pin ${
        isLowTime
          ? 'bg-rose-500/20 text-rose-200 border-rose-400/40 animate-pulse'
          : 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/35'
      }`}
    >
      <Zap className="w-3 h-3 text-amber-300 shrink-0" />
      <span>
        Vòng {Math.min(roundNumber, maxRounds)}/{maxRounds}
      </span>
      {gameEndsAt !== null && (
        <>
          <span className="opacity-50">•</span>
          <Timer className="w-3 h-3 shrink-0" />
          <span>{formatMmSs(remainingMs)}</span>
        </>
      )}
    </span>
  );
});
