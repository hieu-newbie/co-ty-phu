import { memo } from 'react';
import type { DiceRollResult } from '@shared/types';

interface DiceDisplayProps {
  lastDice: DiceRollResult | null;
  isRolling: boolean;
  compact?: boolean;
}

// Vị trí 9 chấm trong lưới 3x3 cho mỗi mặt xúc xắc (1..6)
const PIP_POSITIONS: Record<number, number[]> = {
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

const CUBE_FACES: Array<{ value: number; transform: string }> = [
  { value: 1, transform: 'rotateY(0deg) translateZ(var(--die-half))' },
  { value: 6, transform: 'rotateY(180deg) translateZ(var(--die-half))' },
  { value: 2, transform: 'rotateY(90deg) translateZ(var(--die-half))' },
  { value: 5, transform: 'rotateY(-90deg) translateZ(var(--die-half))' },
  { value: 3, transform: 'rotateX(90deg) translateZ(var(--die-half))' },
  { value: 4, transform: 'rotateX(-90deg) translateZ(var(--die-half))' },
];

function DieFace({ value, compact }: { value: number; compact: boolean }) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  const isRedFace = value === 1 || value === 4;

  return (
    <div
      className={`dice-face rounded-[10px] sm:rounded-[12px] grid grid-cols-3 grid-rows-3 place-items-center ${
        compact ? 'p-1.5 gap-[1px]' : 'p-2 sm:p-2.5 gap-[2px]'
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => {
        const visible = pips.includes(idx);
        const isBigCenterAce = value === 1 && idx === 4;
        return (
          <span
            key={idx}
            className={`rounded-full ${
              isBigCenterAce
                ? compact
                  ? 'w-3 h-3'
                  : 'w-3.5 h-3.5 sm:w-4 sm:h-4'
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
}

function CubeDie3D({
  value,
  rolling,
  compact,
  variant,
}: {
  value: number;
  rolling: boolean;
  compact: boolean;
  variant: 'a' | 'b';
}) {
  const settleTransform =
    FACE_SETTLE_ROTATION[value] ?? FACE_SETTLE_ROTATION[1];

  return (
    <div className="flex flex-col items-center">
      <div
        className={`dice-scene select-none ${
          compact ? 'die-size-compact' : 'die-size-responsive'
        }`}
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
              <DieFace value={face.value} compact={compact} />
            </div>
          ))}
        </div>
      </div>
      {/* Đổ bóng mềm trên mặt nỉ bàn cờ dưới chân xúc xắc 3D */}
      <span
        aria-hidden="true"
        className={`mt-1.5 rounded-full bg-black/55 blur-[3px] transition-all duration-300 ${
          rolling ? 'w-7 h-1.5 opacity-45 scale-75' : 'w-9 h-2 opacity-75'
        }`}
      />
    </div>
  );
}

export const DiceDisplay = memo(function DiceDisplay({
  lastDice,
  isRolling,
  compact = false,
}: DiceDisplayProps) {
  const die1 = lastDice?.die1 ?? 1;
  const die2 = lastDice?.die2 ?? 6;
  const total = lastDice ? lastDice.total : null;

  return (
    <div className="flex items-center justify-center gap-3 sm:gap-4">
      <CubeDie3D value={die1} rolling={isRolling} compact={compact} variant="a" />
      <CubeDie3D value={die2} rolling={isRolling} compact={compact} variant="b" />

      {!isRolling && total !== null && (
        <div className="flex flex-col items-start pl-1">
          <span className="text-[9px] sm:text-[10px] uppercase tracking-widest text-emerald-200/75 font-bold">
            Tổng
          </span>
          <div className="flex items-center gap-1.5">
            <span
              data-testid="dice-total"
              className="font-mono-pin text-xl sm:text-3xl font-black text-white leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
            >
              {total}
            </span>
            {lastDice?.isDouble && (
              <span className="text-[9px] sm:text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 border-b-2 border-orange-800 shadow-md">
                ĐÔI!
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
