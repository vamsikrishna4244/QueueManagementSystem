import { Star } from 'lucide-react';

/**
 * Reusable 1–5 star rating display component.
 */
export default function StarRow({ rating = 0, size = 13, className = '' }) {
  const rounded = Math.round(Number(rating) || 0);
  return (
    <span
      className={`d-inline-flex align-items-center gap-1 ${className}`.trim()}
      aria-label={`${Number(rating || 0).toFixed(1)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          fill={n <= rounded ? '#f59e0b' : 'none'}
          stroke={n <= rounded ? '#f59e0b' : '#cbd5e1'}
        />
      ))}
    </span>
  );
}
