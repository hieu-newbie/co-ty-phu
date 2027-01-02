import { memo } from 'react';
import { Check, Copy, Link2, QrCode, Smartphone, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface InviteQrModalProps {
  roomCode: string;
  inviteUrl: string;
  copiedLink: boolean;
  copiedCode: boolean;
  onCopyLink: () => void;
  onCopyCode: () => void;
  onClose: () => void;
}

/**
 * Modal hiển thị Mã QR mời vào phòng trực tiếp:
 * - Đường dẫn chứa `?room=XXXXXX` để bạn bè quét bằng camera điện thoại
 *   sẽ mở thẳng tab "Vào phòng" và điền sẵn mã PIN 6 ký tự.
 */
export const InviteQrModal = memo(function InviteQrModal({
  roomCode,
  inviteUrl,
  copiedLink,
  copiedCode,
  onCopyLink,
  onCopyCode,
  onClose,
}: InviteQrModalProps) {
  return (
    <div
      data-testid="invite-qr-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Mã QR mời vào phòng"
    >
      <div
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-slate-900 border-t sm:border border-indigo-400/35 shadow-2xl overflow-hidden text-slate-100 animate-sheet-up sm:animate-card-reveal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-4 sm:py-4 bg-gradient-to-r from-indigo-950 via-slate-900 to-violet-950 border-b border-white/10">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white leading-tight">
                  Quét mã QR vào phòng
                </h2>
                <p className="text-[11px] text-slate-300">
                  Tự động mở tab Vào phòng & điền mã PIN
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng mã QR"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 pb-safe space-y-4">
          {/* Nền trắng độ tương phản tối đa để mọi camera điện thoại bắt QR tức thì */}
          <div className="mx-auto w-fit rounded-2xl bg-white p-3.5 shadow-xl ring-4 ring-indigo-500/25">
            <QRCodeSVG
              value={inviteUrl}
              size={212}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#0F172A"
              includeMargin={false}
            />
          </div>

          <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              <span>Mã PIN phòng chơi</span>
            </div>
            <div
              data-testid="qr-room-code"
              className="font-mono-pin text-2xl font-black tracking-[0.25em] text-indigo-200"
            >
              {roomCode}
            </div>
            <p
              data-testid="qr-invite-url"
              className="text-[11px] text-slate-400 break-all font-mono-pin bg-slate-900/80 rounded-lg px-2.5 py-1.5 border border-white/5"
            >
              {inviteUrl}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCopyLink}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white shadow-md transition cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Đã copy link</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Copy Link mời</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onCopyCode}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15 transition cursor-pointer"
            >
              {copiedCode ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Đã copy PIN</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy mã PIN</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
