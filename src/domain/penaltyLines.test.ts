import { afterEach, describe, expect, it } from 'vitest';

import { setLocale } from '../i18n';
import {
  applyHoleMemoMutation,
  buildScorecardView,
  describeHoleScore,
  parseStoredPenaltyLine,
  penaltyBadgeText,
  renderStoredPenaltyText,
  userTypedHoleMemo,
  type ScorecardRound,
} from './scorecard';
import { formatPenaltyHoleSummary } from './scorecardHistory';
import { deserializeScorecardRound, saveScorecardRound, scorecardActiveRoundStorageKey, type StorageLike } from './scorecardStorage';

afterEach(() => {
  setLocale('ko', false);
});

describe('stored penalty lines', () => {
  it('keeps the Korean storage text and renders it for the active language', () => {
    expect(renderStoredPenaltyText('OB 1회')).toBe('OB 1회');
    expect(renderStoredPenaltyText('해저드 1회')).toBe('해저드 1회');
    expect(renderStoredPenaltyText('1번 OB 1회')).toBe('1번 OB 1회');
    expect(renderStoredPenaltyText('OB 1회 (1번)')).toBe('OB 1회 (1번)');
    expect(renderStoredPenaltyText('핀이 앞')).toBe('핀이 앞');

    setLocale('en');

    expect(renderStoredPenaltyText('OB 1회')).toBe('OB ×1');
    expect(renderStoredPenaltyText('해저드 1회')).toBe('Hazard ×1');
    expect(renderStoredPenaltyText('1번 OB 1회')).toBe('Hole 1 OB ×1');
    expect(renderStoredPenaltyText('1번 해저드 2회')).toBe('Hole 1 Hazard ×2');
    expect(renderStoredPenaltyText('OB 1회 (1번)')).toBe('OB ×1 (Hole 1)');
    expect(renderStoredPenaltyText('OB 1회 (1번, 3번) · 해저드 1회 (2번)')).toBe('OB ×1 (Hole 1, Hole 3) · Hazard ×1 (Hole 2)');
    expect(renderStoredPenaltyText('민준 해저드 1회')).toBe('민준 Hazard ×1');
    expect(renderStoredPenaltyText('OB 1회\n핀이 앞')).toBe('OB ×1\n핀이 앞');
  });

  it('loads an old saved round in both languages without rewriting the stored lines', () => {
    const storage = new MemoryStorage();
    saveScorecardRound(storage, playedRound());
    const raw = storage.peek(scorecardActiveRoundStorageKey);
    expect(raw).toContain('1번 OB 1회');
    expect(raw).toContain('민준 해저드 1회');
    expect(raw).not.toContain('Hazard');
    expect(raw).not.toContain('×');

    const loaded = deserializeScorecardRound(raw);
    if (!loaded) throw new Error('old round did not load');
    expect(loaded.holes[0]?.memo).toContain('1번 OB 1회');
    expect(loaded.holes[0]?.memo).toContain('민준 해저드 1회');
    expect(loaded.holes[0]?.memo).toContain('핀이 앞');
    expect(loaded.holes[0]?.penalties).toEqual([
      { playerId: 'player-1', ob: 1, hazard: 0 },
      { playerId: 'player-2', ob: 0, hazard: 1 },
    ]);
    expect(formatPenaltyHoleSummary(loaded)).toBe('1번 OB 1회 (1번) · 민준 해저드 1회 (1번)');
    expect(penaltyBadgeText(loaded.holes[0]?.penalties[0])).toBe('OB 1회');
    expect(describeHoleScore(4, loaded.holes[0]?.scores[0], loaded.holes[0]?.penalties[1])).toMatchObject({
      badges: ['해저드 1회'],
    });

    setLocale('en');

    expect(storage.peek(scorecardActiveRoundStorageKey)).toBe(raw);
    expect(loaded.holes[0]?.memo).toContain('1번 OB 1회');
    expect(renderStoredPenaltyText(loaded.holes[0]?.memo ?? '')).toBe('Hole 1 OB ×1\n민준 Hazard ×1\n핀이 앞');
    expect(formatPenaltyHoleSummary(loaded)).toBe('Hole 1 OB ×1 (Hole 1) · 민준 Hazard ×1 (Hole 1)');
    expect(penaltyBadgeText(loaded.holes[0]?.penalties[0])).toBe('OB ×1');
    expect(penaltyBadgeText(loaded.holes[0]?.penalties[1])).toBe('Hazard ×1');
    expect(buildScorecardView(loaded).reviews[0]?.lostStrokeHoles).toEqual([{ holeNumber: 1, label: 'OB ×1' }]);
    expect(buildScorecardView(loaded).reviews[1]?.lostStrokeHoles).toEqual([{ holeNumber: 1, label: 'Hazard ×1' }]);
    expect(loaded.holes[0]?.memo).not.toContain('×');
    expect(storage.peek(scorecardActiveRoundStorageKey)).toBe(raw);

    setLocale('ko');

    expect(formatPenaltyHoleSummary(loaded)).toBe('1번 OB 1회 (1번) · 민준 해저드 1회 (1번)');
    expect(buildScorecardView(loaded).reviews[0]?.lostStrokeHoles).toEqual([{ holeNumber: 1, label: 'OB 1회' }]);
  });

  it('parses an English display back into the Korean storage lines', () => {
    const round = playedRound();
    setLocale('en');
    const shown = renderStoredPenaltyText(round.holes[0]?.memo ?? '');
    const edited = applyHoleMemoMutation(round, 1, `${shown}\napproach`);

    expect(parseStoredPenaltyLine('Hole 1 OB ×1')).toMatchObject({ prefix: '1번', kind: 'ob', count: 1 });
    expect(userTypedHoleMemo(`${shown}\napproach`)).toBe('핀이 앞\napproach');
    expect(edited.holes[0]?.penalties).toEqual(round.holes[0]?.penalties);
    expect(edited.holes[0]?.memo).toContain('1번 OB 1회');
    expect(edited.holes[0]?.memo).toContain('민준 해저드 1회');
    expect(edited.holes[0]?.memo).toContain('approach');
    expect(edited.holes[0]?.memo).not.toContain('×');
    expect(edited.holes[0]?.memo).not.toContain('Hazard');
  });
});

function playedRound(): ScorecardRound {
  const legacy = JSON.stringify({
    version: 1,
    round: {
      id: 'old-round',
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
      roundName: '토요일',
      courseName: '남코스',
      players: [
        { id: 'player-1', name: '' },
        { id: 'player-2', name: '민준' },
      ],
      settings: { holeCount: 18 },
      holes: [{
        holeNumber: 1,
        par: 4,
        memo: '1번 OB 1회\n민준 해저드 1회\n핀이 앞',
        penalties: [
          { playerId: 'player-1', ob: 1, hazard: 0 },
          { playerId: 'player-2', ob: 0, hazard: 1 },
        ],
        scores: [{ playerId: 'player-2', strokes: 5, entryMode: 'on-putt', onGreenShots: 3, putts: 2 }],
      }],
    },
  });
  const loaded = deserializeScorecardRound(legacy);
  if (!loaded) throw new Error('fixture did not load');
  return loaded;
}

class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  peek(key: string): string {
    return this.values.get(key) ?? '';
  }
}
