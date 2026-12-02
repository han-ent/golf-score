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
  document.documentElement.className = '';
  memoryStorage.clear();
});

describe('app attribution footer', () => {
  it('links han-ent to the repository and omits the blog link until a URL is set', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<App />);
    });

    const credit = document.querySelector('.app-credit');
    if (!(credit instanceof HTMLElement)) {
      throw new Error('missing attribution footer');
    }
    const links = [...credit.querySelectorAll('a')].map((anchor) => ({
      text: anchor.textContent,
      href: anchor.getAttribute('href'),
    }));
    expect(links).toEqual([{ text: 'han-ent', href: 'https://github.com/han-ent/golf-score' }]);
    expect(credit.textContent).toContain('원작');
    expect(credit.textContent).not.toContain('공식 블로그');
    expect(document.body.textContent).toContain('1번 홀');
  });
});
