// ============================================================================
// Bộ sinh số ngẫu nhiên công bằng CSPRNG (crypto.getRandomValues) & UUID
// Không sử dụng Math.random() cho xúc xắc hay xáo bài — loại bỏ modulo bias
// ============================================================================

export type DiceRollerFn = () => [number, number];

function getCryptoApi(): Crypto | null {
  if (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    return globalThis.crypto;
  }
  return null;
}

/** Kiểm tra trình duyệt / môi trường hiện tại có hỗ trợ CSPRNG không */
export function isCsprngAvailable(): boolean {
  return getCryptoApi() !== null;
}

export function randomUUID(): string {
  const cryptoApi = getCryptoApi();
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  if (cryptoApi) {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex
      .slice(6, 8)
      .join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
  }
  throw new Error('Web Crypto CSPRNG (crypto.getRandomValues) không khả dụng.');
}

/**
 * Sinh số nguyên ngẫu nhiên phân phối đều trong [minInclusive, maxExclusive)
 * sử dụng crypto.getRandomValues + rejection sampling (chống modulo bias).
 */
export function randomInt(minInclusive: number, maxExclusive: number): number {
  const min = Math.floor(minInclusive);
  const max = Math.floor(maxExclusive);
  const span = max - min;
  if (span <= 0) return min;
  if (span === 1) return min;

  const cryptoApi = getCryptoApi();
  if (!cryptoApi) {
    throw new Error('Web Crypto CSPRNG (crypto.getRandomValues) không khả dụng.');
  }

  const buf = new Uint32Array(1);
  const maxValid = Math.floor(0x100000000 / span) * span;
  let value = 0;
  do {
    cryptoApi.getRandomValues(buf);
    value = buf[0];
  } while (value >= maxValid);

  return min + (value % span);
}

/** Tung 1 viên xúc xắc 6 mặt công bằng (1..6) bằng CSPRNG */
export function rollFairDie(): number {
  return randomInt(1, 7);
}

/** Tung 2 viên xúc xắc 6 mặt công bằng ([1..6, 1..6]) bằng CSPRNG */
export function rollFairDice(): [number, number] {
  return [rollFairDie(), rollFairDie()];
}

/** Xáo mảng Fisher-Yates không thiên vị bằng CSPRNG */
export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
