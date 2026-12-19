// ============================================================================
// Hiệu ứng pháo giấy (Canvas Confetti) siêu nhẹ 60fps không cần thư viện ngoài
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
  '#FCD34D', // Gold bright
  '#D4AF37', // Metallic gold
  '#34D399', // Neon emerald
  '#F59E0B', // Amber
  '#FEF08A', // Pale gold
  '#38BDF8', // Cyan highlight
];

const HOTEL_CELEBRATION_PALETTE = [
  '#FCD34D',
  '#FB7185',
  '#F43F5E',
  '#D4AF37',
  '#34D399',
  '#FBBF24',
  '#FFFFFF',
];

const VICTORY_PALETTE = [
  '#FCD34D',
  '#D4AF37',
  '#34D399',
  '#38BDF8',
  '#FB7185',
  '#A78BFA',
  '#F97316',
  '#FFFFFF',
];

let canvasEl: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: ConfettiParticle[] = [];
let rafId: number | null = null;
let lastFrameTime = 0;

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

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvasEl.width !== Math.floor(w * dpr) || canvasEl.height !== Math.floor(h * dpr)) {
    canvasEl.width = Math.floor(w * dpr);
    canvasEl.height = Math.floor(h * dpr);
  }
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return ctx;
}

function spawnBurst(options: {
  originX: number; // 0..1
  originY: number; // 0..1
  count: number;
  spreadDeg: number;
  angleDeg: number; // -90 is straight up
  speedMin: number;
  speedMax: number;
  colors: string[];
  gravity?: number;
}) {
  if (typeof window === 'undefined') return;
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
    const size = 6 + Math.random() * 5;
    particles.push({
      x: startX + (Math.random() - 0.5) * 20,
      y: startY + (Math.random() - 0.5) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size,
      height: size * (0.45 + Math.random() * 0.45),
      color: options.colors[Math.floor(Math.random() * options.colors.length)],
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.24,
      tiltAngle: Math.random() * Math.PI * 2,
      tiltSpeed: 0.08 + Math.random() * 0.14,
      alpha: 1,
      gravity: options.gravity ?? 0.32,
      drag: 0.978,
      life: 0,
      maxLife: 46 + Math.random() * 24,
    });
  }

  // Giới hạn tối đa để luôn giữ 60fps trên mobile
  if (particles.length > 260) {
    particles = particles.slice(particles.length - 260);
  }

  startLoop();
}

function tick(now: number) {
  const context = ensureCanvas();
  if (!context || !canvasEl) {
    rafId = null;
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
    if (p.life >= p.maxLife || p.y > h + 40) continue;

    p.vx *= Math.pow(p.drag, dt);
    p.vy = p.vy * Math.pow(p.drag, dt) + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.vr * dt;
    p.tiltAngle += p.tiltSpeed * dt;

    const fadeStart = p.maxLife * 0.68;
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
    context.clearRect(0, 0, w, h);
    rafId = null;
    lastFrameTime = 0;
  }
}

function startLoop() {
  if (rafId !== null || typeof window === 'undefined') return;
  lastFrameTime = 0;
  rafId = window.requestAnimationFrame(tick);
}

/** Pháo giấy nhẹ bắn gọn ở 2 bên mép và tan nhanh, không che đè vùng thông báo chính */
export function firePropertyBuyConfetti(): void {
  spawnBurst({
    originX: 0.04,
    originY: 0.68,
    count: 18,
    spreadDeg: 40,
    angleDeg: -52,
    speedMin: 7,
    speedMax: 12.5,
    colors: LUXURY_GOLD_PALETTE,
    gravity: 0.42,
  });
  spawnBurst({
    originX: 0.96,
    originY: 0.68,
    count: 18,
    spreadDeg: 40,
    angleDeg: -128,
    speedMin: 7,
    speedMax: 12.5,
    colors: LUXURY_GOLD_PALETTE,
    gravity: 0.42,
  });
}

/** Pháo giấy rực rỡ gọn ở 2 mép khi nâng cấp Khách sạn */
export function fireHotelConfetti(): void {
  spawnBurst({
    originX: 0.05,
    originY: 0.62,
    count: 30,
    spreadDeg: 48,
    angleDeg: -55,
    speedMin: 8,
    speedMax: 14,
    colors: HOTEL_CELEBRATION_PALETTE,
    gravity: 0.38,
  });
  spawnBurst({
    originX: 0.95,
    originY: 0.62,
    count: 30,
    spreadDeg: 48,
    angleDeg: -125,
    speedMin: 8,
    speedMax: 14,
    colors: HOTEL_CELEBRATION_PALETTE,
    gravity: 0.38,
  });
}

/** Pháo hoa pháo giấy tưng bừng khi giành Chiến thắng chung cuộc */
export function fireVictoryConfetti(): void {
  const shootWave = () => {
    spawnBurst({
      originX: 0.14,
      originY: 0.72,
      count: 55,
      spreadDeg: 58,
      angleDeg: -60,
      speedMin: 10,
      speedMax: 18,
      colors: VICTORY_PALETTE,
      gravity: 0.3,
    });
    spawnBurst({
      originX: 0.86,
      originY: 0.72,
      count: 55,
      spreadDeg: 58,
      angleDeg: -120,
      speedMin: 10,
      speedMax: 18,
      colors: VICTORY_PALETTE,
      gravity: 0.3,
    });
  };

  shootWave();
  if (typeof window !== 'undefined') {
    window.setTimeout(shootWave, 380);
    window.setTimeout(() => {
      spawnBurst({
        originX: 0.5,
        originY: 0.35,
        count: 64,
        spreadDeg: 130,
        angleDeg: -90,
        speedMin: 6,
        speedMax: 14,
        colors: VICTORY_PALETTE,
        gravity: 0.28,
      });
    }, 760);
  }
}
