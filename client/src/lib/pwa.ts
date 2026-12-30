// ============================================================================
// Hỗ trợ PWA: Đăng ký Service Worker, phát hiện chế độ Standalone & iOS Safari
// ============================================================================

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const IOS_HINT_DISMISSED_KEY = 'ctp_ios_pwa_hint_dismissed';

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mqStandalone = window.matchMedia?.('(display-mode: standalone)').matches;
  const navStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return Boolean(mqStandalone || navStandalone);
}

export function isIosSafariDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' &&
      window.navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && isSafari;
}

export function isIosHintDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function dismissIosHint(): void {
  try {
    localStorage.setItem(IOS_HINT_DISMISSED_KEY, 'true');
  } catch {
    // Ignore storage error
  }
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  // Ở môi trường dev (Vite HMR), gỡ bỏ Service Worker cũ nếu có để tránh cache CSS/JS cũ
  if (!import.meta.env.PROD) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          void reg.unregister();
        }
      })
      .catch(() => undefined);
    return;
  }

  const baseUrl = import.meta.env.BASE_URL || '/';
  const swUrl = `${baseUrl}sw.js`;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(swUrl, { scope: baseUrl })
      .catch((err) => {
        console.warn('[PWA] Không thể đăng ký Service Worker:', err);
      });
  });
}
