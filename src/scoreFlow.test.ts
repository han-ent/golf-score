import { describe, expect, it } from 'vitest';

import type { ScorecardHoleView } from './domain/scorecard';
import { buildScoreFlow, flowTotalText, scoreFlowGeometry, scoreFlowLabel, scoreFlowTone } from './scoreFlow';

describe('score flow', () => {
  it('accumulates relative to par and breaks the curve across an empty hole', () => {
    const points = buildScoreFlow([
      hole(1, '0'),
      hole(2, '—'),
      hole(3, '-1'),
      hole(4, '+1'),
    ], 'player-1');

    expect(points.map((point) => point.cumulative)).toEqual([0, null, -1, 0]);
    expect(points.map((point) => point.tone)).toEqual(['par', 'empty', 'birdie', 'bogey']);
    expect(flowTotalText(0)).toBe('±0');
    expect(scoreFlowLabel(points)).toBe('스코어 흐름, 3홀, 누적 ±0');

    const geometry = scoreFlowGeometry(points);
    expect(geometry.paths).toHaveLength(1);
    expect(geometry.paths[0]).toContain('M');
    expect(geometry.dots.map((dot) => dot.holeNumber)).toEqual([1, 3, 4]);
    expect(geometry.dots[1]!.y).toBeGreaterThan(geometry.dots[0]!.y);
    expect(geometry.dots[0]!.y).toBeCloseTo(geometry.zeroY, 5);
  });

  it('classifies eagle, birdie, par, and worse', () => {
    expect(scoreFlowTone(-3)).toBe('eagle');
    expect(scoreFlowTone(-1)).toBe('birdie');
    expect(scoreFlowTone(0)).toBe('par');
    expect(scoreFlowTone(2)).toBe('double');
    expect(scoreFlowTone(4)).toBe('worse');
    expect(scoreFlowTone(null)).toBe('empty');
    expect(scoreFlowLabel([])).toBe('스코어 흐름, 기록 전');
  });
});

function hole(holeNumber: number, main: string): ScorecardHoleView {
  return {
    holeNumber,
    par: 4,
    memo: '',
    cells: [{ playerId: 'player-1', holeNumber, main, sub: '', badge: '' }],
  };
}
