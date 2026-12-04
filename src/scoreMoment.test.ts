import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { momentForRelative, scoreMomentLabel } from './scoreMoment';

describe('score moment', () => {
  it('names only par, birdie, and eagle', () => {
    expect(momentForRelative(0)).toBe('par');
    expect(momentForRelative(-1)).toBe('birdie');
    expect(momentForRelative(-2)).toBe('eagle');
    expect(momentForRelative(-4)).toBe('eagle');
    expect(momentForRelative(1)).toBeNull();
    expect(momentForRelative(2)).toBeNull();
    expect(scoreMomentLabel('par')).toBe('파');
    expect(scoreMomentLabel('birdie')).toBe('버디');
    expect(scoreMomentLabel('eagle')).toBe('이글');
  });

  it('keeps the celebration behind prefers-reduced-motion', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('.score-moment');
    expect(css).toContain('.flow-pip { transition: none; }');
  });
});
