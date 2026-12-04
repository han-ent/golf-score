import { useEffect, useState } from 'react';

import { availableLocalStorage } from '../browserEnvironment';
import { en } from './en';
import { ko } from './ko';
import type { Messages } from './types';

export type Locale = 'ko' | 'en';
export const localeStorageKey = 'fungolf-scorecard:locale';

export type StorageNotice = keyof Messages['storage'];
export type ExportPhase = 'making' | 'unsupported' | 'opened' | 'cancelled' | 'previewReady' | 'downloadLimited' | 'downloadHold';
export type CountForms = { readonly one: string; readonly many: string };

let current: Locale = 'ko';
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

export function messages(): Messages {
  return current === 'en' ? en : ko;
}

export function fill(template: string, values: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

export function pick(count: number, forms: CountForms): string {
  return count === 1 ? forms.one : forms.many;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function setMeta(attribute: 'name' | 'property', key: string, content: string): void {
  const node = document.head?.querySelector(`meta[${attribute}="${key}"]`);
  if (node) node.setAttribute('content', content);
}

export function applyDocumentLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  const copy = locale === 'en' ? en : ko;
  document.documentElement.lang = locale;
  document.title = copy.meta.title;
  setMeta('name', 'description', copy.meta.description);
  setMeta('property', 'og:title', copy.meta.title);
  setMeta('property', 'og:description', copy.meta.description);
  setMeta('property', 'og:locale', copy.meta.ogLocale);
  setMeta('property', 'og:site_name', copy.meta.title);
  setMeta('property', 'og:image:alt', copy.meta.imageAlt);
  setMeta('name', 'twitter:title', copy.meta.title);
  setMeta('name', 'twitter:description', copy.meta.description);
}

function parseLocale(value: string | null | undefined): Locale | null {
  const normalized = value?.toLowerCase();
  return normalized === 'en' || normalized === 'ko' ? normalized : null;
}

export function readInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'ko';
  try {
    const queried = parseLocale(new URLSearchParams(window.location.search).get('lang'));
    if (queried) {
      availableLocalStorage()?.setItem(localeStorageKey, queried);
      return queried;
    }
  } catch {
    return readStoredLocale() ?? 'ko';
  }
  return readStoredLocale() ?? 'ko';
}

function readStoredLocale(): Locale | null {
  try {
    return parseLocale(availableLocalStorage()?.getItem(localeStorageKey));
  } catch {
    return null;
  }
}

export function setLocale(locale: Locale, persist = true): void {
  current = locale;
  if (persist) {
    try {
      availableLocalStorage()?.setItem(localeStorageKey, locale);
    } catch {
      // The round still works when the language preference cannot be stored.
    }
  }
  applyDocumentLocale(locale);
  notify();
}

export function dateLocale(): 'ko-KR' | 'en-US' {
  return current === 'en' ? 'en-US' : 'ko-KR';
}

export function useI18n(): {
  readonly locale: Locale;
  readonly m: Messages;
  readonly setLocale: (locale: Locale) => void;
} {
  const [locale, setState] = useState<Locale>(() => {
    const initial = readInitialLocale();
    current = initial;
    applyDocumentLocale(initial);
    return initial;
  });

  useEffect(() => subscribe(() => setState(getLocale())), []);

  return {
    locale,
    m: locale === 'en' ? en : ko,
    setLocale: (next) => setLocale(next),
  };
}
