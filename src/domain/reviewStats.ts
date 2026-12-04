import { fill, messages } from '../i18n';
import { relativeScoreLabel, type ScorecardPlayerReview } from './scorecard';

export type ReviewStatUnit = 'strokes' | 'decimal' | 'relative' | 'percent' | 'count';

export type ReviewStat = {
  readonly id: string;
  readonly label: string;
  readonly display: string;
  readonly formula: string;
  readonly explanation: string;
  readonly numeric: number | null;
  readonly unit: ReviewStatUnit;
};

type StatDefinition = {
  readonly id: string;
  readonly label: string;
  readonly unit: ReviewStatUnit;
  readonly formula: string;
  readonly explanation: string;
};

const statUnits: readonly { readonly id: keyof ReturnType<typeof messages>['stats']; readonly unit: ReviewStatUnit }[] = [
  { id: 'totalStrokes', unit: 'strokes' },
  { id: 'strokesPerHole', unit: 'decimal' },
  { id: 'frontRelative', unit: 'relative' },
  { id: 'backRelative', unit: 'relative' },
  { id: 'averageOnGreenShots', unit: 'decimal' },
  { id: 'averagePutts', unit: 'decimal' },
  { id: 'puttsPerGir', unit: 'decimal' },
  { id: 'girRate', unit: 'percent' },
  { id: 'scrambling', unit: 'percent' },
  { id: 'birdieOrBetterRate', unit: 'percent' },
  { id: 'bogeyAvoidance', unit: 'percent' },
  { id: 'bounceBackRate', unit: 'percent' },
  { id: 'par3Average', unit: 'decimal' },
  { id: 'par4Average', unit: 'decimal' },
  { id: 'par5Average', unit: 'decimal' },
  { id: 'onePutt', unit: 'percent' },
  { id: 'threePutt', unit: 'percent' },
  { id: 'obCount', unit: 'count' },
  { id: 'hazardCount', unit: 'count' },
];

export function reviewStatDefinition(id: string): StatDefinition | undefined {
  const shape = statUnits.find((item) => item.id === id);
  const copy = messages().stats[id as keyof ReturnType<typeof messages>['stats']];
  if (!shape || !copy) return undefined;
  return { id, unit: shape.unit, label: copy.label, formula: copy.formula, explanation: copy.explanation };
}

export function reviewStatIds(): readonly string[] {
  return statUnits.map((definition) => definition.id);
}

export function reviewStatsFor(review: ScorecardPlayerReview): readonly ReviewStat[] {
  const scored = review.completedHoles > 0;
  return statUnits.flatMap((shape) => {
    const definition = reviewStatDefinition(shape.id);
    if (!definition) return [];
    const numeric = numericFor(review, definition.id);
    return [{
      ...definition,
      numeric,
      display: displayFor(review, definition.id, definition.unit, numeric, scored),
    }];
  });
}

export function formatStatValue(value: number, unit: ReviewStatUnit): string {
  const rounded = roundToOneDecimal(value);
  if (unit === 'percent') {
    return `${rounded}%`;
  }
  if (unit === 'relative') {
    return relativeScoreLabel(rounded);
  }
  return `${rounded}`;
}

export function formatStatDelta(delta: number, unit: ReviewStatUnit): string {
  const rounded = roundToOneDecimal(delta);
  if (rounded === 0) {
    return unit === 'percent' ? '0%p' : '0';
  }
  const sign = rounded > 0 ? '+' : '';
  return unit === 'percent' ? `${sign}${rounded}%p` : `${sign}${rounded}`;
}

function displayFor(review: ScorecardPlayerReview, id: string, unit: ReviewStatUnit, numeric: number | null, scored: boolean): string {
  if (!scored || numeric === null) {
    return '—';
  }
  const display = messages().statDisplay;
  if (id === 'onePutt') {
    return fill(display.timesPercent, { count: review.onePuttCount, percent: formatStatValue(numeric, 'percent') });
  }
  if (id === 'threePutt') {
    return fill(display.timesPercent, { count: review.threePuttCount, percent: formatStatValue(numeric, 'percent') });
  }
  if (id === 'obCount' || id === 'hazardCount') {
    return fill(display.count, { n: numeric });
  }
  if (id === 'totalStrokes') {
    return fill(display.strokes, { n: numeric });
  }
  return formatStatValue(numeric, unit);
}

function numericFor(review: ScorecardPlayerReview, id: string): number | null {
  switch (id) {
    case 'totalStrokes':
      return review.completedHoles > 0 ? review.totalStrokes : null;
    case 'strokesPerHole':
      return review.strokesPerHole;
    case 'frontRelative':
      return review.frontHoles > 0 ? review.frontRelative : null;
    case 'backRelative':
      return review.backHoles > 0 ? review.backRelative : null;
    case 'averageOnGreenShots':
      return review.averageOnGreenShots;
    case 'averagePutts':
      return review.averagePutts;
    case 'puttsPerGir':
      return review.puttsPerGir;
    case 'girRate':
      return review.girRate;
    case 'scrambling':
      return review.parSaveRate;
    case 'birdieOrBetterRate':
      return review.birdieOrBetterRate;
    case 'bogeyAvoidance':
      return review.bogeyAvoidance;
    case 'bounceBackRate':
      return review.bounceBackRate;
    case 'par3Average':
      return review.par3Average;
    case 'par4Average':
      return review.par4Average;
    case 'par5Average':
      return review.par5Average;
    case 'onePutt':
      return review.onePuttRate;
    case 'threePutt':
      return review.threePuttRate;
    case 'obCount':
      return review.completedHoles > 0 ? review.obCount : null;
    case 'hazardCount':
      return review.completedHoles > 0 ? review.hazardCount : null;
    default:
      return null;
  }
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}
