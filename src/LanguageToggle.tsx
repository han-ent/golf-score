import { setLocale, useI18n } from './i18n';

export function LanguageToggle() {
  const { locale, m } = useI18n();
  return (
    <div className="lang-toggle" role="radiogroup" aria-label={m.language.group}>
      <button type="button" role="radio" lang="ko" aria-checked={locale === 'ko'} aria-label={m.language.korean} onClick={() => setLocale('ko')}>한</button>
      <button type="button" role="radio" lang="en" aria-checked={locale === 'en'} aria-label={m.language.english} onClick={() => setLocale('en')}>EN</button>
    </div>
  );
}
