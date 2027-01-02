// ============================================================================
// Bộ tạo âm thanh bằng Web Audio API thuần (không cần file .mp3 bên ngoài)
// - Có DynamicsCompressorNode + Master Gain limiter chống rè/clipping tuyệt đối
//   khi nhiều âm thanh phát chồng liên tiếp (bước nhảy, mua đất, emote...).
// - Có cooldown tối thiểu theo loại âm và tự động ngắt kết nối node sau khi dừng.
// ============================================================================

import type { EmoteId } from '@shared/types';

const SOUND_STORAGE_KEY = 'ctp_sound_enabled';

const STEP_PENTATONIC_HZ = [440, 493.88, 554.37, 659.25, 739.99, 880];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled: boolean;
  private readonly lastPlayedAt = new Map<string, number>();

  constructor() {
    this.enabled = this.loadPreference();
  }

  private loadPreference(): boolean {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }

  public toggle(): boolean {
    const next = !this.enabled;
    this.setEnabled(next);
    if (next) {
      this.playClick();
    }
    return next;
  }

  /** Chống phát chồng quá dày cùng một hiệu ứng âm thanh */
  private allowPlay(channelKey: string, minIntervalMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayedAt.get(channelKey) ?? -Infinity;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayedAt.set(channelKey, now);
    return true;
  }

  private getAudioBus(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        // Master Gain -> DynamicsCompressorNode (soft limiter chống rè hoàn toàn) -> destination
        const master = this.ctx.createGain();
        master.gain.value = 0.72;

        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const limiter = this.ctx.createDynamicsCompressor();
          limiter.threshold.value = -12;
          limiter.knee.value = 12;
          limiter.ratio.value = 8;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.12;
          master.connect(limiter);
          limiter.connect(this.ctx.destination);
        } else {
          master.connect(this.ctx.destination);
        }
        this.masterGain = master;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.masterGain) return null;
      return { ctx: this.ctx, out: this.masterGain };
    } catch {
      return null;
    }
  }

  private getShortNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.045));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const decay = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * decay * decay;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    endFreq?: number
  ): void {
    const bus = this.getAudioBus();
    if (!bus) return;
    const { ctx, out } = bus;
    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const safeDur = Math.max(0.025, duration);
      const attack = Math.min(0.01, safeDur * 0.25);

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, endFreq),
          now + safeDur
        );
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.min(0.24, volume), now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);

      osc.connect(gain);
      gain.connect(out);

      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };

      osc.start(now);
      osc.stop(now + safeDur + 0.015);
    } catch {
      // Ignore audio scheduling errors in restricted sandboxes
    }
  }

  /** Tạo tiếng gõ xúc xắc gỗ ngắn bằng bandpass noise burst (gọn nhẹ, không chói) */
  private playWoodTap(startOffset: number, centerHz: number, volume = 0.14): void {
    const bus = this.getAudioBus();
    if (!bus) return;
    const { ctx, out } = bus;
    try {
      const now = ctx.currentTime + startOffset;
      const src = ctx.createBufferSource();
      src.buffer = this.getShortNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(centerHz, now);
      filter.Q.setValueAtTime(3.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      src.onended = () => {
        try {
          src.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };

      src.start(now);
      src.stop(now + 0.045);
    } catch {
      // ignore
    }
  }

  /** Nhấn nút nhẹ */
  public playClick(): void {
    if (!this.allowPlay('click', 45)) return;
    this.playTone(600, 0, 0.045, 'triangle', 0.075, 740);
  }

  /** Tiếng lắc xúc xắc gỗ lách cách chân thực, gọn nhẹ không rè */
  public playDiceRoll(): void {
    if (!this.allowPlay('dice', 220)) return;
    const taps = [
      { t: 0.0, f: 920, w: 360, v: 0.13 },
      { t: 0.065, f: 1180, w: 440, v: 0.12 },
      { t: 0.135, f: 1020, w: 390, v: 0.11 },
      { t: 0.21, f: 1340, w: 480, v: 0.12 },
      { t: 0.295, f: 1120, w: 420, v: 0.1 },
      { t: 0.38, f: 1460, w: 540, v: 0.13 },
    ];
    for (const tap of taps) {
      this.playWoodTap(tap.t, tap.f, tap.v);
      this.playTone(tap.w, tap.t, 0.036, 'triangle', 0.065, tap.w * 0.72);
    }
  }

  /** Tiếng bước nhảy quân cờ êm tai, có cooldown chống rè khi đi 12 bước nhanh */
  public playStep(stepIndex = 0): void {
    if (!this.allowPlay('step', 42)) return;
    const freq = STEP_PENTATONIC_HZ[stepIndex % STEP_PENTATONIC_HZ.length];
    this.playTone(freq, 0, 0.048, 'sine', 0.075, freq * 1.1);
  }

  /** Tiếng mua đất / chốt sổ đỏ (hợp âm sáng chắc gọn) */
  public playBuyProperty(): void {
    if (!this.allowPlay('buy', 110)) return;
    this.playTone(659.25, 0, 0.09, 'triangle', 0.11); // E5
    this.playTone(987.77, 0.065, 0.14, 'sine', 0.12); // B5
    this.playTone(1318.51, 0.13, 0.24, 'sine', 0.13); // E6
  }

  /** Tiếng thu tiền / ting tiền (nhận lương, xây nhà, giao dịch thành công) */
  public playCashDing(): void {
    if (!this.allowPlay('cash', 90)) return;
    this.playTone(1174.66, 0, 0.11, 'sine', 0.11); // D6
    this.playTone(1760.0, 0.075, 0.22, 'sine', 0.12); // A6
  }

  /** Tiếng trả tiền thuê / nộp thuế */
  public playPayMoney(): void {
    if (!this.allowPlay('pay', 100)) return;
    this.playTone(440, 0, 0.095, 'triangle', 0.095, 360);
    this.playTone(329.63, 0.085, 0.14, 'triangle', 0.09, 275);
  }

  /** Tiếng rút thẻ Cơ Hội / Khí Vận */
  public playCardDraw(): void {
    if (!this.allowPlay('card', 140)) return;
    this.playTone(587.33, 0, 0.08, 'sine', 0.095); // D5
    this.playTone(783.99, 0.065, 0.09, 'sine', 0.105); // G5
    this.playTone(1046.5, 0.13, 0.18, 'sine', 0.11); // C6
  }

  /** Tiếng trả giá đấu giá */
  public playAuctionBid(): void {
    if (!this.allowPlay('bid', 80)) return;
    this.playTone(880, 0, 0.065, 'triangle', 0.095, 1046.5);
  }

  /** Tiếng vào tù / cảnh báo nợ */
  public playJail(): void {
    if (!this.allowPlay('jail', 250)) return;
    this.playTone(293.66, 0, 0.13, 'triangle', 0.09); // D4
    this.playTone(277.18, 0.12, 0.13, 'triangle', 0.09); // C#4
    this.playTone(261.63, 0.24, 0.14, 'triangle', 0.09); // C4
    this.playTone(196.0, 0.36, 0.3, 'triangle', 0.1, 175); // G3
  }

  /** Tiếng thả biểu cảm nhanh (vui tai, nhẹ nhàng) */
  public playEmote(emoteId: EmoteId): void {
    if (!this.allowPlay('emote', 180)) return;
    switch (emoteId) {
      case 'laugh':
        this.playTone(740, 0, 0.06, 'sine', 0.085, 880);
        this.playTone(880, 0.07, 0.07, 'sine', 0.085, 1046);
        break;
      case 'cry':
        this.playTone(587, 0, 0.11, 'sine', 0.08, 494);
        this.playTone(466, 0.11, 0.14, 'sine', 0.08, 392);
        break;
      case 'clap':
        this.playWoodTap(0, 1400, 0.12);
        this.playWoodTap(0.08, 1550, 0.12);
        this.playWoodTap(0.16, 1700, 0.13);
        break;
      case 'angry':
        this.playTone(240, 0, 0.09, 'triangle', 0.095, 190);
        this.playTone(210, 0.08, 0.12, 'triangle', 0.095, 165);
        break;
      case 'rich':
        this.playTone(1046.5, 0, 0.08, 'sine', 0.09);
        this.playTone(1318.5, 0.06, 0.08, 'sine', 0.1);
        this.playTone(1567.98, 0.12, 0.18, 'sine', 0.11);
        break;
    }
  }

  /** Tiếng tích tắc nhẹ 5 giây cuối đồng hồ lượt */
  public playTimerTick(): void {
    if (!this.allowPlay('tick', 750)) return;
    this.playWoodTap(0, 1850, 0.085);
  }

  /** Tiếng chiến thắng (Fanfare) */
  public playVictory(): void {
    if (!this.allowPlay('victory', 500)) return;
    const notes = [
      { f: 523.25, t: 0.0, d: 0.13 }, // C5
      { f: 659.25, t: 0.11, d: 0.13 }, // E5
      { f: 783.99, t: 0.22, d: 0.13 }, // G5
      { f: 1046.5, t: 0.33, d: 0.44 }, // C6
      { f: 783.99, t: 0.33, d: 0.4 }, // G5 harmony
      { f: 659.25, t: 0.33, d: 0.4 }, // E5 harmony
    ];
    for (const n of notes) {
      this.playTone(n.f, n.t, n.d, 'triangle', 0.11);
    }
  }
}

export const soundEngine = new SoundEngine();
