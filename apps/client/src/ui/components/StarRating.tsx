import React from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  stars: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}

const SIZE_MAP = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-10 h-10',
};

export const StarRating: React.FC<StarRatingProps> = ({
  stars,
  max = 3,
  size = 'md',
  animated = false,
}) => {
  return (
    <div className="inline-flex items-center gap-1" aria-label={`${stars} of ${max} stars`}>
      {Array.from({ length: max }).map((_, index) => {
        const filled = index < stars;
        return (
          <Star
            key={index}
            style={animated && filled ? { animationDelay: `${index * 160}ms` } : undefined}
            className={`${SIZE_MAP[size]} ${
              filled
                ? `text-amber-400 fill-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)] ${
                    animated ? 'animate-kb-star' : ''
                  }`
                : 'text-stone-600 fill-stone-800/70'
            }`}
          />
        );
      })}
    </div>
  );
};
