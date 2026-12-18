// ============================================================================
// Tiện ích sinh số ngẫu nhiên & UUID chạy thuần trên trình duyệt (Web Crypto)
// ============================================================================

export function randomUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Trả về số nguyên ngẫu nhiên trong khoảng [minInclusive, maxExclusive) */
export function randomInt(minInclusive: number, maxExclusive: number): number {
  const span = maxExclusive - minInclusive;
  if (span <= 0) return minInclusive;

  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const buf = new Uint32Array(1);
    const maxValid = Math.floor(0x100000000 / span) * span;
    let value = 0;
    do {
      crypto.getRandomValues(buf);
      value = buf[0];
    } while (value >= maxValid);
    return minInclusive + (value % span);
  }

  return minInclusive + Math.floor(Math.random() * span);
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
