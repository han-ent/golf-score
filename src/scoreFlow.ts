import { fill, messages, pick } from './i18n';
import { relativeScoreLabel, type ScorecardHoleView } from './domain/scorecard';

export type ScoreFlowTone = 'empty' | 'eagle' | 'birdie' | 'par' | 'bogey' | 'double' | 'worse';

export type ScoreFlowPoint = {
  readonly holeNumber: number;
  readonly par: number;
  readonly relative: number | null;
  readonly cumulative: number | null;
  readonly tone: ScoreFlowTone;
};

export type ScoreFlowDot = {
  readonly x: number;
  readonly y: number;
  readonly holeNumber: number;
};

export const scoreFlowChartWidth = 180;
export const scoreFlowChartHeight = 48;

export const scoreFlowPalette: Record<ScoreFlowTone, { readonly fill: string; readonly ink: string; readonly stroke: string }> = {
  empty: { fill: '#efeae1', ink: '#5c564c', stroke: '#d9d2c5' },
  eagle: { fill: '#143028', ink: '#f3efe6', stroke: '#143028' },
  birdie: { fill: '#2f6b4f', ink: '#f3efe6', stroke: '#2f6b4f' },
  par: { fill: '#ffffff', ink: '#17241f', stroke: '#1e3d32' },
  bogey: { fill: '#e7d3a4', ink: '#2a2416', stroke: '#c6b07a' },
  double: { fill: '#e4b8b2', ink: '#4a1f1f', stroke: '#c98b84' },
  worse: { fill: '#8d3b3b', ink: '#f3efe6', stroke: '#8d3b3b' },
};

export function relativeFromMain(main: string | undefined): number | null {
  if (!main || main === '—' || main === '·') return null;
  const value = Number(main);
  return Number.isFinite(value) ? value : null;
}

export function scoreFlowTone(relative: number | null): ScoreFlowTone {
  if (relative === null) return 'empty';
  if (relative <= -2) return 'eagle';
  if (relative === -1) return 'birdie';
  if (relative === 0) return 'par';
  if (relative === 1) return 'bogey';
  if (relative === 2) return 'double';
  return 'worse';
}

export function flowToneLabel(tone: ScoreFlowTone): string {
  return messages().flowTone[tone];
}

export function flowTotalText(total: number | null): string {
  if (total === null) return messages().flow.before;
  return total === 0 ? '±0' : relativeScoreLabel(total);
}

export function buildScoreFlow(holes: readonly ScorecardHoleView[], playerId: string): readonly ScoreFlowPoint[] {
  let running = 0;
  return holes.map((hole) => {
    const cell = hole.cells.find((candidate) => candidate.playerId === playerId);
    const relative = relativeFromMain(cell?.main);
    if (relative === null) {
      return { holeNumber: hole.holeNumber, par: hole.par, relative: null, cumulative: null, tone: 'empty' };
    }
    running += relative;
    return { holeNumber: hole.holeNumber, par: hole.par, relative, cumulative: running, tone: scoreFlowTone(relative) };
  });
}

export function scoreFlowTotal(points: readonly ScoreFlowPoint[]): number | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const cumulative = points[index]?.cumulative;
    if (typeof cumulative === 'number') return cumulative;
  }
  return null;
}

export function scoreFlowCompleted(points: readonly ScoreFlowPoint[]): number {
  return points.filter((point) => point.relative !== null).length;
}

export function scoreFlowLabel(points: readonly ScoreFlowPoint[]): string {
  const total = scoreFlowTotal(points);
  const completed = scoreFlowCompleted(points);
  if (total === null || completed === 0) return messages().flow.empty;
  return fill(pick(completed, messages().flow.summary), { n: completed, total: flowTotalText(total) });
}

export function flowPipLabel(point: ScoreFlowPoint): string {
  if (point.relative === null) return fill(messages().flow.pipEmpty, { n: point.holeNumber });
  return fill(messages().flow.pip, { n: point.holeNumber, tone: flowToneLabel(point.tone), relative: relativeScoreLabel(point.relative) });
}

export function scoreFlowGeometry(
  points: readonly ScoreFlowPoint[],
  width = scoreFlowChartWidth,
  height = scoreFlowChartHeight,
): { readonly zeroY: number; readonly paths: readonly string[]; readonly dots: readonly ScoreFlowDot[] } {
  const padX = 4;
  const padY = 6;
  const values = points.flatMap((point) => (point.cumulative === null ? [] : [point.cumulative]));
  let min = Math.min(0, ...values);
  let max = Math.max(0, ...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const yFor = (value: number) => padY + ((max - value) / span) * (height - padY * 2);
  const count = Math.max(points.length, 1);
  const xFor = (index: number) => (count === 1 ? width / 2 : padX + (index / (count - 1)) * (width - padX * 2));
  const dots: ScoreFlowDot[] = [];
  const paths: string[] = [];
  let command = '';
  let segmentPoints = 0;
  points.forEach((point, index) => {
    if (point.cumulative === null) {
      if (segmentPoints >= 2) paths.push(command);
      command = '';
      segmentPoints = 0;
      return;
    }
    const x = roundTenth(xFor(index));
    const y = roundTenth(yFor(point.cumulative));
    dots.push({ x, y, holeNumber: point.holeNumber });
    command += segmentPoints === 0 ? `M${x} ${y}` : ` L${x} ${y}`;
    segmentPoints += 1;
  });
  if (segmentPoints >= 2) paths.push(command);
  return { zeroY: roundTenth(yFor(0)), paths, dots };
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}
