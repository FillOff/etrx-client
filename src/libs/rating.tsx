import type { ReactNode } from 'react';

// Codeforces rating colors
export function ratingColor(rating?: number | null): string | undefined {
  if (!rating || rating <= 0) return undefined;
  if (rating >= 3000) return '#FF0000';
  if (rating >= 2400) return '#FF0000';
  if (rating >= 2100) return '#FF8C00';
  if (rating >= 1900) return '#AA00AA';
  if (rating >= 1600) return '#0000FF';
  if (rating >= 1400) return '#03A89E';
  if (rating >= 1200) return '#008000';
  return '#808080';
}

export function ratingStyle(rating?: number | null) {
  const color = ratingColor(rating);
  return color ? { color, fontWeight: 600 } : undefined;
}

// Legendary Grandmaster (3000+): first letter is black, the rest is red.
export function ratingContent(
  text: string,
  rating?: number | null,
): ReactNode {
  if (rating != null && rating >= 3000 && text.length > 0) {
    return (
      <>
        <span style={{ color: '#000000' }}>{text[0]}</span>
        <span style={{ color: '#FF0000' }}>{text.slice(1)}</span>
      </>
    );
  }
  return text;
}
