import { memo, useEffect, useRef, useState } from 'react';
import type { DiceRollResult } from '@shared/types';
import { soundEngine } from '../lib/sound';

interface DiceDisplayProps {
  lastDice: DiceRollResult | null;
  /** Bật quay từ trạng thái pha MOVING hoặc để component tự quản lý theo rollId */
  isRolling?: boolean;
  compact?: boolean;
  mini?: boolean;
  /** Chế độ Mượt: dùng xúc xắc 2D thuần transform GPU thay vì 6 mặt preserve-3d */
  smoothMode?: boolean;
  /** Chỉ bật tiếng xúc xắc ở instance chính để tránh phát trùng lặp */
  playSound?: boolean;
}

// Vị trí 9 chấm trong lưới 3x3 cho mỗi mặt xúc xắc (1..6)
const PIP_POSITIONS: Record<number, readonly number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// Góc xoay khối lập phương để đưa đúng mặt 1..6 hướng thẳng về người xem
const FACE_SETTLE_ROTATION: Record<number, string> = {
  1: 'rotateX(0deg) rotateY(0deg)',
  2: 'rotateX(0deg) rotateY(-90deg)',
  3: 'rotateX(-90deg) rotateY(0deg)',
  4: 'rotateX(90deg) rotateY(0deg)',
  5: 'rotateX(0deg) rotateY(90deg)',
  6: 'rotateX(0deg) rotateY(180deg)',
};

const CUBE_FACES: ReadonlyArray<{ value: number; transform: string }> = [
  { value: 1, transform: 'rotateY(0deg) translateZ(var(--die-half))' },
  { value: 6, transform: 'rotateY(180deg) translateZ(var(--die-half))' },
  { value: 2, transform: 'rotateY(90deg) translateZ(var(--die-half))' },
  { value: 5, transform: 'rotateY(-90deg) translateZ(var(--die-half))' },
  { value: 3, transform: 'rotateX(90deg) translateZ(var(--die-half))' },
  { value: 4, transform: 'rotateX(-90deg) translateZ(var(--die-half))' },
];

const PIP_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

// Khử trùng lặp âm thanh xúc xắc giữa 2D và 2 instance responsive trong 3D
let lastPlayedDiceSoundRollId: string | null = null;

const DieFace = memo(function DieFace({
  value,
  compact,
  mini,
}: {
  value: number;
  compact: boolean;
  mini: boolean;
}) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  const isRedFace = value === 1 || value === 4;

  return (
    <div
      className={`dice-face grid grid-cols-3 grid-rows-3 place-items-center ${
        mini
          ? 'rounded-[7px] p-1 gap-[1px]'
          : compact
            ? 'rounded-[10px] p-1.5 gap-[1px]'
            : 'rounded-[10px] sm:rounded-[12px] p-2 sm:p-2.5 gap-[2px]'
      }`}
    >
      {PIP_SLOTS.map((idx) => {
        const visible = pips.includes(idx);
        const isBigCenterAce = value === 1 && idx === 4;
        return (
          <span
            key={idx}
            className={`rounded-full ${
              isBigCenterAce
                ? mini
                  ? 'w-2 h-2'
                  : compact
                    ? 'w-3 h-3'
                    : 'w-3.5 h-3.5 sm:w-4 sm:h-4'
                : mini
                  ? 'w-[5px] h-[5px]'
                  : compact
                    ? 'w-1.5 h-1.5'
                    : 'w-2 h-2 sm:w-2.5 sm:h-2.5'
            } ${
              visible
                ? isRedFace
                  ? 'dice-pip-red'
                  : 'dice-pip-dark'
                : 'opacity-0'
            }`}
          />
        );
      })}
    </div>
  );
});

const CubeDie = memo(function CubeDie({
  value,
  rolling,
  compact,
  mini,
  variant,
  smoothMode,
}: {
  value: number;
  rolling: boolean;
  compact: boolean;
  mini: boolean;
  variant: 'a' | 'b';
  smoothMode: boolean;
}) {
  const sizeCls = mini
    ? 'die-size-mini'
    : compact
      ? 'die-size-compact'
      : 'die-size-responsive';

  // Chế độ Mượt: 1 mặt phẳng xoay GPU siêu nhẹ (không dựng 6 mặt preserve-3d)
  if (smoothMode) {
    return (
      <div className="flex flex-col items-center">
        <div
          className={`relative select-none ${sizeCls} ${
            rolling
              ? variant === 'a'
                ? 'animate-dice-smooth-a'
                : 'animate-dice-smooth-b'
              : ''
          }`}
          aria-label={`Xúc xắc ${value}`}
        >
          <DieFace value={value} compact={compact} mini={mini} />
        </div>
      </div>
    );
  }

  const settleTransform =
    FACE_SETTLE_ROTATION[value] ?? FACE_SETTLE_ROTATION[1];

  return (
    <div className="flex flex-col items-center">
      <div
        className={`dice-scene select-none ${sizeCls}`}
        aria-label={`Xúc xắc ${value}`}
      >
        <div
          className={`dice-cube ${
            rolling
              ? variant === 'a'
                ? 'animate-dice-3d-a'
                : 'animate-dice-3d-b'
              : ''
          }`}
          style={rolling ? undefined : { transform: settleTransform }}
        >
          {CUBE_FACES.map((face) => (
            <div
              key={face.value}
              className="absolute inset-0"
              style={{
                transform: face.transform,
                backfaceVisibility: 'hidden',
              }}
            >
              <DieFace value={face.value} compact={compact} mini={mini} />
            </div>
          ))}
        </div>
      </div>
      {/* Bóng đổ thuần radial-gradient (không dùng filter: blur()) để giữ 60fps */}
      {!mini && (
        <span
          aria-hidden="true"
          className={`dice-shadow-oval mt-1.5 w-10 h-2 rounded-full ${
            rolling ? 'opacity-45 scale-75' : 'opacity-80 scale-100'
          }`}
        />
      )}
    </div>
  );
});

/**
 * Component Xúc xắc độc lập tự quản lý trạng thái quay bằng CSS Keyframes GPU:
 * - Tách hoàn toàn state `rollingAnim` khỏi component cha GameBoard để khi bấm
 *   Tung Xúc Xắc không kéo theo re-render cả bàn cờ, bảng người chơi hay chat.
 */
export const DiceDisplay = memo(function DiceDisplay({
  lastDice,
  isRolling = false,
  compact = false,
  mini = false,
  smoothMode = false,
  playSound = false,
}: DiceDisplayProps) {
  const [internalRolling, setInternalRolling] = useState(false);
  const lastRollIdRef = useRef<string | null>(lastDice?.rollId ?? null);

  useEffect(() => {
    const rollId = lastDice?.rollId ?? null;
    if (!rollId || rollId === lastRollIdRef.current) return;
    lastRollIdRef.current = rollId;

    if (playSound && lastPlayedDiceSoundRollId !== rollId) {
      lastPlayedDiceSoundRollId = rollId;
      soundEngine.playDiceRoll();
    }

    setInternalRolling(true);
    const duration = smoothMode ? 360 : 480;
    const timer = window.setTimeout(() => setInternalRolling(false), duration);
    return () => window.clearTimeout(timer);
  }, [lastDice?.rollId, smoothMode, playSound]);

  const activeRolling = isRolling || internalRolling;
  const die1 = lastDice?.die1 ?? 1;
  const die2 = lastDice?.die2 ?? 6;
  const total = lastDice ? lastDice.total : null;

  return (
    <div
      className={`flex items-center justify-center ${
        mini ? 'gap-1.5' : 'gap-3 sm:gap-4'
      }`}
    >
      <CubeDie
        value={die1}
        rolling={activeRolling}
        compact={compact}
        mini={mini}
        variant="a"
        smoothMode={smoothMode}
      />
      <CubeDie
        value={die2}
        rolling={activeRolling}
        compact={compact}
        mini={mini}
        variant="b"
        smoothMode={smoothMode}
      />

      {!activeRolling && total !== null && (
        <div className={`flex flex-col items-start ${mini ? 'pl-0.5' : 'pl-1'}`}>
          <span
            className={`uppercase tracking-widest text-emerald-200/80 font-bold leading-none ${
              mini ? 'text-[8px]' : 'text-[9px] sm:text-[10px]'
            }`}
          >
            Tổng
          </span>
          <div className="flex items-center gap-1">
            <span
              data-testid="dice-total"
              className={`font-mono-pin font-black text-white leading-none ${
                mini ? 'text-base' : 'text-xl sm:text-3xl'
              }`}
            >
              {total}
            </span>
            {lastDice?.isDouble && (
              <span
                className={`font-black uppercase rounded bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 border-b border-orange-800 ${
                  mini
                    ? 'text-[8px] px-1 py-[1px]'
                    : 'text-[9px] sm:text-[10px] px-1.5 py-0.5'
                }`}
              >
                ĐÔI!
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
