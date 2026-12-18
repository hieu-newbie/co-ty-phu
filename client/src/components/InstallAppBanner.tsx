import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import {
  dismissIosHint,
  isIosHintDismissed,
  isIosSafariDevice,
  isRunningStandalone,
  type BeforeInstallPromptEvent,
} from '../lib/pwa';

interface UsePwaInstallResult {
  canInstallNative: boolean;
  showIosHint: boolean;
  promptInstall: () => Promise<void>;
  dismissIos: () => void;
}

export function usePwaInstall(): UsePwaInstallResult {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(() => isRunningStandalone());
  const [iosDismissed, setIosDismissed] = useState(() => isIosHintDismissed());

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const promptInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      setIsStandalone(true);
    }
  };

  const dismissIos = () => {
    dismissIosHint();
    setIosDismissed(true);
  };

  const showIosHint =
    !isStandalone && !deferredPrompt && isIosSafariDevice() && !iosDismissed;

  return {
    canInstallNative: Boolean(deferredPrompt && !isStandalone),
    showIosHint,
    promptInstall,
    dismissIos,
  };
}

interface InstallAppButtonProps {
  canInstall: boolean;
  onInstall: () => void;
}

export function InstallAppButton({
  canInstall,
  onInstall,
}: InstallAppButtonProps) {
  if (!canInstall) return null;

  return (
    <button
      type="button"
      data-testid="install-pwa-btn"
      onClick={onInstall}
      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white shadow-md transition cursor-pointer"
    >
      <Download className="w-4 h-4 shrink-0" />
      <span>Cài App</span>
    </button>
  );
}

interface IosInstallBannerProps {
  visible: boolean;
  onDismiss: () => void;
}

export function IosInstallBanner({
  visible,
  onDismiss,
}: IosInstallBannerProps) {
  if (!visible) return null;

  return (
    <div
      data-testid="ios-install-hint"
      className="rounded-2xl bg-slate-900/85 border border-indigo-400/35 text-slate-100 px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2.5 text-xs sm:text-sm backdrop-blur-md"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-400/35 text-indigo-300 flex items-center justify-center shrink-0">
          <Share className="w-4 h-4" />
        </span>
        <span className="leading-snug">
          Bấm <strong>Chia sẻ</strong> → <strong>Thêm vào MH chính</strong> để
          chơi toàn màn hình như ứng dụng gốc.
        </span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Đóng hướng dẫn cài đặt"
        className="min-w-[44px] min-h-[44px] -mr-1.5 rounded-xl hover:bg-white/10 text-slate-400 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
