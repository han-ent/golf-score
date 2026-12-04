// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';

const memoryStorage = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    getItem(key: string): string | null { return values.get(key) ?? null; },
    setItem(key: string, value: string): void { values.set(key, value); },
    removeItem(key: string): void { values.delete(key); },
    clear(): void { values.clear(); },
  };
});

vi.mock('./browserEnvironment', () => ({
  availableLocalStorage: () => memoryStorage,
}));

let root: Root | null = null;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  document.body.innerHTML = '';
  memoryStorage.clear();
});

describe('par birdie eagle moment and live score flow', () => {
  it('celebrates par, birdie, and eagle, skips bogey, and updates the flow immediately', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<App />);
    });

    expect(document.querySelector('.score-flow-total')?.textContent).toBe('기록 전');
    expect(document.querySelector('.app-credit')?.textContent).toContain('원작');
    expect(document.querySelector('.app-credit')?.textContent).not.toContain('공식 블로그');

    await act(async () => {
      button('파').click();
    });
    expect(document.querySelector('[data-score-moment]')?.getAttribute('data-score-moment')).toBe('par');
    expect(document.querySelector('[data-tone="par"]')).toBeTruthy();
    expect(document.querySelector('.score-flow-total')?.textContent).toBe('±0');

    await act(async () => {
      button('다음 홀').click();
    });
    expect(document.querySelector('[data-score-moment]')).toBeNull();
    await act(async () => {
      button('보기').click();
    });
    expect(document.querySelector('[data-score-moment]')).toBeNull();
    expect(document.querySelector('.score-flow-total')?.textContent).toBe('+1');

    await act(async () => {
      button('다음 홀').click();
    });
    await act(async () => {
      onButton('1').click();
    });
    expect(document.querySelector('[data-score-moment="birdie"]')?.textContent).toBe('버디');
    expect(document.querySelector('.score-flow-total')?.textContent).toBe('±0');

    await act(async () => {
      button('다음 홀').click();
    });
    await act(async () => {
      button('파 5').click();
    });
    await act(async () => {
      onButton('1').click();
    });
    expect(document.querySelector('[data-score-moment="eagle"]')?.textContent).toBe('이글');

    await act(async () => {
      const pip = document.querySelector('[aria-label="1번 홀 파 0"]');
      if (!(pip instanceof HTMLButtonElement)) throw new Error('missing hole pip');
      pip.click();
    });
    expect(document.querySelector('h1')?.textContent).toBe('1번 홀');
  });
});

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`missing ${name}`);
  return found;
}

function onButton(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('[aria-label="온"] button')].find((item) => item.textContent?.trim() === name);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`missing on ${name}`);
  return found;
}
