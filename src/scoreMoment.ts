import { messages } from './i18n';

export type ScoreMomentKind = 'par' | 'birdie' | 'eagle';

export function momentForRelative(relative: number): ScoreMomentKind | null {
  if (relative === 0) return 'par';
  if (relative === -1) return 'birdie';
  if (relative <= -2) return 'eagle';
  return null;
}

export function scoreMomentLabel(kind: ScoreMomentKind): string {
  return messages().moment[kind];
}

export function prefersReducedScoreMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
