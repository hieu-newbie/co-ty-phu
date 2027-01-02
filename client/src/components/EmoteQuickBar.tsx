import { memo, useEffect, useState } from 'react';
import { EMOTE_OPTIONS, getEmoteOption } from '@shared/boardData';
import type { EmoteId, PlayerEmoteEvent } from '@shared/types';

interface EmoteQuickBarProps {
  disabled?: boolean;
  compact?: boolean;
  onSendEmote: (emoteId: EmoteId) => void;
}

const EMOTE_COOLDOWN_MS = 1200;

/**
 * Thanh thả Emote nhanh (5 biểu cảm: Cười, Khóc, Vỗ tay, Tức giận, Đại gia):
 * - Mỗi nút tối thiểu 40x40px chạm dễ dàng trên cả điện thoại lẫn máy tính.
 * - Có cooldown 1.2s chống spam.
 */
export const EmoteQuickBar = memo(function EmoteQuickBar({
  disabled = false,
  compact = false,
  onSendEmote,
}: EmoteQuickBarProps) {
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [isCooling, setIsCooling] = useState(false);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setIsCooling(false);
      return;
    }
    setIsCooling(true);
    const delay = cooldownUntil - Date.now();
    const timer = window.setTimeout(() => setIsCooling(false), delay);
    return () => window.clearTimeout(timer);
  }, [cooldownUntil]);

  const handleClick = (emoteId: EmoteId) => {
    if (disabled || isCooling) return;
    setCooldownUntil(Date.now() + EMOTE_COOLDOWN_MS);
    onSendEmote(emoteId);
  };

  return (
    <div
      data-testid={compact ? 'emote-quick-bar-compact' : 'emote-quick-bar'}
      role="group"
      aria-label="Thả biểu cảm nhanh"
      className={`flex items-center justify-between gap-1 rounded-xl border border-white/10 bg-slate-950/65 ${
        compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
      }`}
    >
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 shrink-0 pl-0.5 hidden sm:inline">
        Biểu cảm
      </span>
      <div className="flex items-center justify-around sm:justify-end gap-1 flex-1">
        {EMOTE_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            data-testid={`emote-btn-${option.id}`}
            disabled={disabled || isCooling}
            onClick={() => handleClick(option.id)}
            title={`Thả biểu cảm: ${option.label}`}
            aria-label={`Thả biểu cảm ${option.label}`}
            className="min-w-[40px] min-h-[40px] lg:min-w-[36px] lg:min-h-[34px] rounded-xl bg-slate-800/85 hover:bg-indigo-500/25 active:scale-90 border border-white/10 hover:border-indigo-400/45 flex items-center justify-center text-lg lg:text-base transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed select-none"
          >
            <span aria-hidden="true">{option.emoji}</span>
          </button>
        ))}
      </div>
    </div>
  );
});

interface EmoteFloatingBubbleProps {
  emote?: PlayerEmoteEvent;
  size?: 'sm' | 'md';
  positionClass?: string;
}

/** Bong bóng biểu cảm nổi trên avatar/quân cờ người chơi trong 3 giây (thuần GPU transform + opacity) */
export const EmoteFloatingBubble = memo(function EmoteFloatingBubble({
  emote,
  size = 'md',
  positionClass = '-top-8 left-1/2',
}: EmoteFloatingBubbleProps) {
  if (!emote) return null;
  const opt = getEmoteOption(emote.emoteId);

  return (
    <div
      key={emote.id}
      data-testid={`emote-bubble-${emote.playerId}`}
      aria-live="polite"
      className={`animate-emote-bubble pointer-events-none absolute ${positionClass} z-40 inline-flex items-center gap-1 rounded-full bg-slate-950/95 border border-amber-300/65 shadow-xl whitespace-nowrap ${
        size === 'sm' ? 'px-1.5 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'
      }`}
    >
      <span aria-hidden="true" className="leading-none">
        {opt.emoji}
      </span>
      {size === 'md' && (
        <span className="text-[10px] font-extrabold text-amber-200 leading-none">
          {opt.label}
        </span>
      )}
    </div>
  );
});
