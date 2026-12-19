import { memo, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Coins,
  Dices,
  Gavel,
  Handshake,
  Home,
  Landmark,
  Lock,
  Receipt,
  ScrollText,
  Sparkles,
} from 'lucide-react';
import type { GameLogEntry, GameLogType } from '@shared/types';

interface GameLogPanelProps {
  logs: GameLogEntry[];
  variant?: 'center' | 'card';
  heightClass?: string;
  embedded?: boolean;
  fillHeight?: boolean;
}

function LogTypeIcon({ type }: { type: GameLogType }) {
  const cls = 'w-3 h-3 shrink-0 mt-0.5';
  switch (type) {
    case 'dice':
      return <Dices className={`${cls} text-indigo-400`} />;
    case 'buy':
      return <Home className={`${cls} text-emerald-400`} />;
    case 'rent':
      return <Coins className={`${cls} text-rose-400`} />;
    case 'card':
      return <Sparkles className={`${cls} text-sky-400`} />;
    case 'tax':
      return <Receipt className={`${cls} text-amber-400`} />;
    case 'jail':
      return <Lock className={`${cls} text-rose-400`} />;
    case 'build':
      return <Building2 className={`${cls} text-emerald-400`} />;
    case 'mortgage':
      return <Landmark className={`${cls} text-amber-400`} />;
    case 'auction':
      return <Gavel className={`${cls} text-amber-300`} />;
    case 'trade':
      return <Handshake className={`${cls} text-cyan-400`} />;
    case 'debt':
    case 'bankrupt':
      return <AlertTriangle className={`${cls} text-rose-400`} />;
    case 'turn':
    default:
      return <ArrowRight className={`${cls} text-slate-400`} />;
  }
}

function getLogTone(type: GameLogType): { center: string; card: string } {
  switch (type) {
    case 'dice':
      return {
        center: 'text-indigo-200',
        card: 'text-indigo-200 bg-indigo-500/10 border-indigo-400/20',
      };
    case 'buy':
    case 'build':
      return {
        center: 'text-emerald-300',
        card: 'text-emerald-200 bg-emerald-500/10 border-emerald-400/20',
      };
    case 'rent':
    case 'jail':
    case 'debt':
    case 'bankrupt':
      return {
        center: 'text-rose-300',
        card: 'text-rose-200 bg-rose-500/10 border-rose-400/25',
      };
    case 'card':
      return {
        center: 'text-sky-300',
        card: 'text-sky-200 bg-sky-500/10 border-sky-400/20',
      };
    case 'tax':
    case 'mortgage':
    case 'auction':
      return {
        center: 'text-amber-300',
        card: 'text-amber-200 bg-amber-500/10 border-amber-400/20',
      };
    case 'trade':
      return {
        center: 'text-cyan-300',
        card: 'text-cyan-200 bg-cyan-500/10 border-cyan-400/20',
      };
    default:
      return {
        center: 'text-slate-300',
        card: 'text-slate-200 bg-slate-800/60 border-white/10',
      };
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const GameLogPanel = memo(function GameLogPanel({
  logs,
  variant = 'center',
  heightClass = 'h-32',
  embedded = false,
  fillHeight = false,
}: GameLogPanelProps) {
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: logs.length > 1 ? 'smooth' : 'auto',
    });
  }, [logs.length]);

  if (variant === 'center') {
    return (
      <div className="w-full rounded-xl sm:rounded-2xl bg-slate-950/65 backdrop-blur-sm border border-white/10 overflow-hidden flex flex-col min-h-0">
        <div className="px-2.5 py-1 bg-slate-900/75 border-b border-white/10 flex items-center justify-between shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[10px] xl:text-[11px] font-bold uppercase tracking-wider text-slate-300">
            <ScrollText className="w-3 h-3 text-indigo-400" />
            Lịch sử ván đấu
          </span>
          <span className="text-[10px] font-mono-pin font-semibold text-slate-400">
            {logs.length} sự kiện
          </span>
        </div>

        <div
          ref={feedRef}
          data-testid="game-log-feed"
          className={`${heightClass} overflow-y-auto overscroll-contain touch-scroll custom-scrollbar px-2.5 py-1.5 space-y-1 text-left`}
        >
          {logs.map((entry) => {
            const tone = getLogTone(entry.type);
            return (
              <div
                key={entry.id}
                className="flex items-start gap-1.5 text-[10.5px] xl:text-xs leading-snug"
              >
                <LogTypeIcon type={entry.type} />
                <span className={`flex-1 ${tone.center}`}>{entry.text}</span>
                <span className="shrink-0 text-[9px] text-slate-500 font-mono-pin mt-0.5">
                  {formatTime(entry.timestamp)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        embedded
          ? `flex flex-col overflow-hidden ${fillHeight ? 'flex-1 h-full min-h-0' : ''}`
          : `bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 overflow-hidden flex flex-col ${
              fillHeight ? 'h-full min-h-0' : ''
            }`
      }
    >
      {!embedded && (
        <div className="px-4 py-3 border-b border-white/10 bg-slate-950/45 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
              <ScrollText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">Lịch sử ván đấu</h3>
              <p className="text-[11px] text-slate-400">Đồng bộ thời gian thực</p>
            </div>
          </div>
          <span className="text-xs font-mono-pin font-bold text-slate-300 bg-white/10 border border-white/10 px-2.5 py-0.5 rounded-full">
            {logs.length}
          </span>
        </div>
      )}

      <div
        ref={feedRef}
        data-testid="game-log-feed"
        className={`${
          fillHeight ? 'flex-1 min-h-0' : heightClass
        } overflow-y-auto overscroll-contain touch-scroll custom-scrollbar p-2.5 space-y-1.5 bg-slate-950/35`}
      >
        {logs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500">
            Chưa có diễn biến nào.
          </div>
        ) : (
          logs.map((entry) => {
            const tone = getLogTone(entry.type);
            return (
              <div
                key={entry.id}
                className={`flex items-start gap-2 rounded-xl border px-2.5 py-1.5 text-xs leading-snug ${tone.card}`}
              >
                <LogTypeIcon type={entry.type} />
                <span className="flex-1">{entry.text}</span>
                <span className="shrink-0 text-[10px] opacity-60 font-mono-pin">
                  {formatTime(entry.timestamp)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
