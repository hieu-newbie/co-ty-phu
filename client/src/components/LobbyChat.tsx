import { memo, useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { QUICK_CHAT_PRESETS } from '@shared/boardData';
import type { ChatMessage } from '@shared/types';

interface LobbyChatProps {
  messages: ChatMessage[];
  currentPlayerId: string;
  disabled?: boolean;
  onSendMessage: (text: string) => void;
  title?: string;
  heightClass?: string;
  compact?: boolean;
  fillHeight?: boolean;
  embedded?: boolean;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const LobbyChat = memo(function LobbyChat({
  messages,
  currentPlayerId,
  disabled = false,
  onSendMessage,
  title = 'Chat phòng chờ',
  heightClass = 'h-[360px] sm:h-[420px]',
  compact = false,
  fillHeight = false,
  embedded = false,
}: LobbyChatProps) {
  const [text, setText] = useState('');
  const feedRef = useRef<HTMLDivElement | null>(null);

  // Chỉ cuộn nội bộ khung chat, không đẩy trang chính
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: messages.length > 1 ? 'smooth' : 'auto',
    });
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSendMessage(trimmed);
    setText('');
  };

  return (
    <div
      className={
        embedded
          ? `flex flex-col overflow-hidden ${fillHeight ? 'flex-1 h-full min-h-0' : ''}`
          : `bg-slate-900/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/10 flex flex-col overflow-hidden ${
              fillHeight ? 'h-full min-h-0' : ''
            }`
      }
    >
      {/* Header (ẩn khi nhúng bên trong card có sẵn tab header) */}
      {!embedded && (
        <div
          className={`${
            compact ? 'px-3 py-2' : 'px-4 py-3'
          } border-b border-white/10 flex items-center justify-between bg-slate-950/45 shrink-0`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`${
                compact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'
              } bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0`}
            >
              <MessageCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold text-white truncate">
                {title}
              </h3>
              {!compact && (
                <p className="text-[11px] text-slate-400">
                  Trao đổi trực tiếp với mọi người trong phòng
                </p>
              )}
            </div>
          </div>
          <span className="text-xs font-mono-pin font-bold text-slate-300 bg-white/10 border border-white/10 px-2 py-0.5 rounded-full shrink-0">
            {messages.length}
          </span>
        </div>
      )}

      {/* Messages Feed */}
      <div
        ref={feedRef}
        className={`${
          fillHeight ? 'flex-1 min-h-0' : heightClass
        } overflow-y-auto overscroll-contain touch-scroll custom-scrollbar ${
          compact ? 'p-2.5 space-y-2' : 'p-4 space-y-3'
        } bg-slate-950/35`}
      >
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs sm:text-sm text-slate-500">
            Chưa có tin nhắn nào. Hãy gửi lời chào!
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.type === 'system') {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span className="inline-block text-center text-[11px] font-medium text-indigo-200/90 bg-indigo-500/15 border border-indigo-400/25 rounded-full px-3 py-0.5">
                    {msg.text}
                  </span>
                </div>
              );
            }

            const isMe = msg.senderId === currentPlayerId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`flex items-center gap-1.5 mb-0.5 px-1 ${
                    isMe ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: msg.senderColor ?? '#818cf8' }}
                  />
                  <span className="text-[11px] font-bold text-slate-300">
                    {isMe ? 'Bạn' : msg.senderName}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono-pin">
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs sm:text-sm leading-relaxed break-words shadow-md ${
                    isMe
                      ? 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white rounded-tr-sm'
                      : 'bg-slate-800/90 text-slate-100 border border-white/10 rounded-tl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Chat Pills — ẩn scrollbar thô và mờ dần tinh tế ở mép phải */}
      <div
        className={`${
          compact ? 'px-2.5 pt-1.5 pb-1' : 'px-3 pt-2 pb-1.5'
        } border-t border-white/10 bg-slate-900/60 shrink-0`}
      >
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none quick-chat-fade-mask pr-6">
          {QUICK_CHAT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              onClick={() => onSendMessage(preset)}
              className={`shrink-0 ${
                compact ? 'min-h-[30px] text-[11px] px-2.5 py-0.5' : 'min-h-[40px] text-xs px-3 py-1.5'
              } font-medium rounded-full bg-slate-800/90 hover:bg-indigo-500/25 hover:text-indigo-200 hover:border-indigo-400/40 text-slate-300 border border-white/10 transition cursor-pointer disabled:opacity-45`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className={`${compact ? 'p-2' : 'p-3'} bg-slate-950/55 border-t border-white/5 flex items-center gap-2 shrink-0`}
      >
        <input
          type="text"
          maxLength={300}
          disabled={disabled}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nhập tin nhắn..."
          className={`flex-1 min-w-0 ${
            compact ? 'min-h-[36px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-3.5 py-2.5 text-sm'
          } rounded-xl border border-white/10 bg-slate-900/90 text-slate-100 placeholder:text-slate-500 focus:border-indigo-400/70 focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 transition`}
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          aria-label="Gửi tin nhắn"
          className={`shrink-0 ${
            compact ? 'min-w-[36px] min-h-[36px]' : 'min-w-[44px] min-h-[44px]'
          } rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed text-white flex items-center justify-center transition cursor-pointer shadow-md`}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
});
