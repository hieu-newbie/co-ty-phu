// ============================================================================
// Hiệu ứng pháo giấy (Canvas Confetti) siêu nhẹ 60fps:
// - Hạn chế số lượng hạt tối đa (<= 96 hạt), giới hạn DPR <= 1.5
// - Tự tháo hẳn thẻ <canvas> khỏi DOM sau khi chạy xong để trả 100% bộ nhớ GPU
// - Tự bỏ qua khi người chơi bật "Chế độ Mượt" (data-smooth-mode="true")
// ============================================================================

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  height: number;
  color: string;
  rotation: number;
  vr: number;
  tiltAngle: number;
  tiltSpeed: number;
  alpha: number;
  gravity: number;
  drag: number;
  life: number;
  maxLife: number;
}

const LUXURY_GOLD_PALETTE = [
  '#FCD34D',
  '#D4AF37',
  '#34D399',
  '#F59E0B',
  '#38BDF8',
];

const HOTEL_CELEBRATION_PALETTE = [
  '#FCD34D',
  '#FB7185',
  '#F43F5E',
  '#34D399',
  '#FFFFFF',
];

const VICTORY_PALETTE = [
  '#FCD34D',
  '#34D399',
  '#38BDF8',
  '#FB7185',
  '#A78BFA',
  '#F97316',
];

const MAX_CONFETTI_PARTICLES = 96;

let canvasEl: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: ConfettiParticle[] = [];
let rafId: number | null = null;
let lastFrameTime = 0;

function isSmoothModeActive(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.smoothMode === 'true';
}

function cleanupCanvas(): void {
  if (rafId !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  lastFrameTime = 0;
  particles = [];
  if (canvasEl && canvasEl.parentNode) {
    canvasEl.parentNode.removeChild(canvasEl);
  }
  canvasEl = null;
  ctx = null;
}

/** Dừng & dọn sạch ngay lập tức lớp canvas pháo giấy (dùng khi bật Chế độ Mượt hoặc rời phòng) */
export function clearConfetti(): void {
  cleanupCanvas();
}

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  if (!canvasEl || !document.body.contains(canvasEl)) {
    canvasEl = document.createElement('canvas');
    canvasEl.setAttribute('aria-hidden', 'true');
    canvasEl.style.position = 'fixed';
    canvasEl.style.inset = '0';
    canvasEl.style.width = '100vw';
    canvasEl.style.height = '100vh';
    canvasEl.style.pointerEvents = 'none';
    canvasEl.style.zIndex = '70';
    document.body.appendChild(canvasEl);
    ctx = canvasEl.getContext('2d');
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const targetW = Math.floor(w * dpr);
  const targetH = Math.floor(h * dpr);
  if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
    canvasEl.width = targetW;
    canvasEl.height = targetH;
  }
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return ctx;
}

function spawnBurst(options: {
  originX: number;
  originY: number;
  count: number;
  spreadDeg: number;
  angleDeg: number;
  speedMin: number;
  speedMax: number;
  colors: string[];
  gravity?: number;
}) {
  if (typeof window === 'undefined' || isSmoothModeActive()) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const startX = w * options.originX;
  const startY = h * options.originY;
  const baseRad = (options.angleDeg * Math.PI) / 180;
  const spreadRad = (options.spreadDeg * Math.PI) / 180;

  for (let i = 0; i < options.count; i += 1) {
    const angle = baseRad + (Math.random() - 0.5) * spreadRad;
    const speed =
      options.speedMin + Math.random() * (options.speedMax - options.speedMin);
    const size = 5 + Math.random() * 4;
    particles.push({
      x: startX + (Math.random() - 0.5) * 18,
      y: startY + (Math.random() - 0.5) * 14,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size,
      height: size * (0.45 + Math.random() * 0.4),
      color: options.colors[Math.floor(Math.random() * options.colors.length)],
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.22,
      tiltAngle: Math.random() * Math.PI * 2,
      tiltSpeed: 0.08 + Math.random() * 0.12,
      alpha: 1,
      gravity: options.gravity ?? 0.36,
      drag: 0.976,
      life: 0,
      maxLife: 38 + Math.random() * 18,
    });
  }

  if (particles.length > MAX_CONFETTI_PARTICLES) {
    particles = particles.slice(particles.length - MAX_CONFETTI_PARTICLES);
  }

  startLoop();
}

function tick(now: number) {
  if (isSmoothModeActive()) {
    cleanupCanvas();
    return;
  }

  const context = ensureCanvas();
  if (!context || !canvasEl) {
    cleanupCanvas();
    return;
  }

  const dt = lastFrameTime ? Math.min(2, (now - lastFrameTime) / 16.67) : 1;
  lastFrameTime = now;

  const w = window.innerWidth;
  const h = window.innerHeight;
  context.clearRect(0, 0, w, h);

  const nextParticles: ConfettiParticle[] = [];
  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife || p.y > h + 30) continue;

    const dragPow = Math.pow(p.drag, dt);
    p.vx *= dragPow;
    p.vy = p.vy * dragPow + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.vr * dt;
    p.tiltAngle += p.tiltSpeed * dt;

    const fadeStart = p.maxLife * 0.65;
    p.alpha =
      p.life > fadeStart
        ? Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart))
        : 1;

    context.save();
    context.globalAlpha = p.alpha;
    context.translate(p.x, p.y);
    context.rotate(p.rotation);
    context.scale(1, Math.cos(p.tiltAngle));
    context.fillStyle = p.color;
    context.fillRect(-p.size / 2, -p.height / 2, p.size, p.height);
    context.restore();

    nextParticles.push(p);
  }

  particles = nextParticles;

  if (particles.length > 0) {
    rafId = window.requestAnimationFrame(tick);
  } else {
    // Dọn sạch hẳn canvas khỏi DOM ngay khi hạt cuối tan hết
    cleanupCanvas();
  }
}

function startLoop() {
  if (rafId !== null || typeof window === 'undefined') return;
  lastFrameTime = 0;
  rafId = window.requestAnimationFrame(tick);
}

/** Pháo giấy nhẹ bắn gọn ở 2 mép khi mua đất (tối ưu số hạt) */
export function firePropertyBuyConfetti(): void {
  spawnBurst({
    originX: 0.04,
    originY: 0.68,
    count: 10,
    spreadDeg: 38,
    angleDeg: -52,
    speedMin: 7,
    speedMax: 12,
    colors: LUXURY_GOLD_PALETTE,
    gravity: 0.44,
  });
  spawnBurst({
    originX: 0.96,
    originY: 0.68,
    count: 10,
    spreadDeg: 38,
    angleDeg: -128,
    speedMin: 7,
    speedMax: 12,
    colors: LUXURY_GOLD_PALETTE,
    gravity: 0.44,
  });
}

/** Pháo giấy gọn khi nâng cấp Khách sạn */
export function fireHotelConfetti(): void {
  spawnBurst({
    originX: 0.05,
    originY: 0.62,
    count: 16,
    spreadDeg: 45,
    angleDeg: -55,
    speedMin: 8,
    speedMax: 13.5,
    colors: HOTEL_CELEBRATION_PALETTE,
    gravity: 0.4,
  });
  spawnBurst({
    originX: 0.95,
    originY: 0.62,
    count: 16,
    spreadDeg: 45,
    angleDeg: -125,
    speedMin: 8,
    speedMax: 13.5,
    colors: HOTEL_CELEBRATION_PALETTE,
    gravity: 0.4,
  });
}

/** Pháo giấy chiến thắng gọn nhẹ (tự dọn sạch sau ~1.2s) */
export function fireVictoryConfetti(): void {
  spawnBurst({
    originX: 0.14,
    originY: 0.65,
    count: 24,
    spreadDeg: 56,
    angleDeg: -65,
    speedMin: 9,
    speedMax: 15,
    colors: VICTORY_PALETTE,
    gravity: 0.34,
  });
  spawnBurst({
    originX: 0.86,
    originY: 0.65,
    count: 24,
    spreadDeg: 56,
    angleDeg: -115,
    speedMin: 9,
    speedMax: 15,
    colors: VICTORY_PALETTE,
    gravity: 0.34,
  });
}
