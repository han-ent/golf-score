// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from './App';
import { localeStorageKey, setLocale } from './i18n';

let root: Root | null = null;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  document.body.innerHTML = '';
  document.documentElement.className = '';
  localStorage.clear();
  setLocale('ko', false);
  window.history.replaceState(null, '', '/');
});

describe('language toggle', () => {
  it('switches visible copy and keeps the choice after a remount', async () => {
    await renderApp();

    expect(document.documentElement.lang).toBe('ko');
    expect(document.title).toBe('골프 스코어');
    expect(text()).toContain('다음 홀');
    expect(text()).toContain('골프 스코어');
    expect(text()).toContain('라운드 리뷰');
    expect(text()).not.toContain('Next hole');

    await act(async () => {
      button('EN').click();
    });

    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Golf Score');
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('shots to the green');
    expect(text()).toContain('Next hole');
    expect(text()).toContain('Golf Score');
    expect(text()).toContain('Round review');
    expect(text()).not.toContain('다음 홀');
    expect(localStorage.getItem(localeStorageKey)).toBe('en');

    await renderApp();

    expect(document.documentElement.lang).toBe('en');
    expect(text()).toContain('Next hole');
    expect(text()).toContain('Saved on this device');
    expect(localStorage.getItem(localeStorageKey)).toBe('en');

    await act(async () => {
      button('한').click();
    });

    expect(document.documentElement.lang).toBe('ko');
    expect(text()).toContain('다음 홀');
    expect(text()).toContain('이 기기에 저장됨');
    expect(localStorage.getItem(localeStorageKey)).toBe('ko');
  });

  it('honors ?lang=en over a stored Korean choice', async () => {
    localStorage.setItem(localeStorageKey, 'ko');
    window.history.replaceState(null, '', '/?lang=en');

    await renderApp();

    expect(document.documentElement.lang).toBe('en');
    expect(text()).toContain('Previous hole');
    expect(text()).not.toContain('이전 홀');
    expect(localStorage.getItem(localeStorageKey)).toBe('en');
  });
});

async function renderApp(): Promise<void> {
  act(() => {
    root?.unmount();
  });
  document.body.innerHTML = '';
  if (!document.querySelector('meta[name="description"]')) {
    const meta = document.createElement('meta');
    meta.name = 'description';
    meta.content = '';
    document.head.append(meta);
  }
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => {
    root?.render(<App />);
  });
}

function text(): string {
  return document.body.textContent ?? '';
}

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`missing ${name}`);
  return found;
}
