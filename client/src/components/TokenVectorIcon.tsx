import {
  Bike,
  Crown,
  Flame,
  GraduationCap,
  Sailboat,
  Sparkles,
} from 'lucide-react';
import type { PlayerTokenId } from '@shared/types';

interface TokenVectorIconProps {
  tokenId: PlayerTokenId;
  className?: string;
}

/** Biểu tượng SVG vector sắc nét thay thế Emoji cho 6 quân cờ */
export function TokenVectorIcon({
  tokenId,
  className = 'w-4 h-4',
}: TokenVectorIconProps) {
  switch (tokenId) {
    case 'xe-may':
      return <Bike className={className} />;
    case 'thuyen-rong':
      return <Sailboat className={className} />;
    case 'non-la':
      return <Sparkles className={className} />;
    case 'vuong-mien':
      return <Crown className={className} />;
    case 'den-long':
      return <Flame className={className} />;
    case 'mu-ty-phu':
      return <GraduationCap className={className} />;
  }
}
