export type ScoreMomentKind = 'par' | 'birdie' | 'eagle';

export function momentForRelative(relative: number): ScoreMomentKind | null {
  if (relative === 0) return 'par';
  if (relative === -1) return 'birdie';
  if (relative <= -2) return 'eagle';
  return null;
}

export function scoreMomentLabel(kind: ScoreMomentKind): string {
  if (kind === 'par') return '파';
  if (kind === 'birdie') return '버디';
  return '이글';
}

export function prefersReducedScoreMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
