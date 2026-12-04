import { describe, expect, it } from 'vitest';

import { en } from './en';
import { ko } from './ko';

function leaves(value: unknown, path: string, found: Map<string, string>): void {
  if (typeof value === 'string') {
    found.set(path, value);
    return;
  }
  if (!value || typeof value !== 'object') {
    throw new Error(`${path || 'root'} is not a string catalog`);
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    leaves((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key, found);
  }
}

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '').sort();
}

describe('language catalogs', () => {
  it('fails when English is missing a Korean key or a placeholder', () => {
    const korean = new Map<string, string>();
    const english = new Map<string, string>();
    leaves(ko, '', korean);
    leaves(en, '', english);

    const missingInEnglish = [...korean.keys()].filter((key) => !english.has(key));
    const missingInKorean = [...english.keys()].filter((key) => !korean.has(key));
    const placeholderMismatches = [...korean.keys()].flatMap((key) => {
      const left = placeholders(korean.get(key) ?? '');
      const right = placeholders(english.get(key) ?? '');
      return left.join() === right.join() ? [] : [`${key}: {${left.join(', ')}} vs {${right.join(', ')}}`];
    });

    expect(missingInEnglish).toEqual([]);
    expect(missingInKorean).toEqual([]);
    expect(placeholderMismatches).toEqual([]);
    expect(korean.size).toBeGreaterThan(0);
    for (const [key, value] of korean) {
      expect(value.trim(), key).not.toBe('');
      expect(english.get(key)?.trim(), key).not.toBe('');
    }
  });
});
