import type { AppLanguage, LanguageSetting, ResolvedLanguage } from '../types';
import { enUSMessages } from './en-US';
import { zhCNMessages, type MessageKey } from './zh-CN';

export type MessageParams = Record<string, string | number>;

const MESSAGES: Record<ResolvedLanguage, Record<MessageKey, string>> = {
  'zh-CN': zhCNMessages,
  'en-US': enUSMessages,
};

let activeLanguageSetting: LanguageSetting = 'system';

export function normalizeLanguageSetting(value: unknown): LanguageSetting {
  if (value === 'zh-CN' || value === 'zh') return 'zh-CN';
  if (value === 'en-US' || value === 'en') return 'en-US';
  return 'system';
}

export function resolveLanguage(
  setting?: LanguageSetting | string | null,
  systemLanguage?: string,
): ResolvedLanguage {
  const normalized = normalizeLanguageSetting(setting);
  if (normalized === 'zh-CN' || normalized === 'en-US') {
    return normalized;
  }
  const detected =
    systemLanguage ??
    (typeof navigator !== 'undefined' && typeof navigator.language === 'string'
      ? navigator.language
      : '');
  return detected.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
}

export function toFontLanguage(language: ResolvedLanguage): AppLanguage {
  return language === 'en-US' ? 'en' : 'zh';
}

export function setActiveLanguageSetting(setting?: LanguageSetting | string | null): void {
  activeLanguageSetting = normalizeLanguageSetting(setting);
}

export function getActiveLanguageSetting(): LanguageSetting {
  return activeLanguageSetting;
}

export function getResolvedLanguage(systemLanguage?: string): ResolvedLanguage {
  return resolveLanguage(activeLanguageSetting, systemLanguage);
}

export function getWindowTitle(language: ResolvedLanguage): string {
  return MESSAGES[language]['app.windowTitle'];
}

export function syncDocumentLanguage(language: ResolvedLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = language;
  document.title = getWindowTitle(language);
}

/**
 * Resolve simple ICU-style plural blocks: `{count, plural, zero {...} one {...} other {...}}`.
 */
function interpolatePlurals(template: string, params: MessageParams, language: ResolvedLanguage): string {
  const pluralPattern = /\{(\w+),\s*plural,\s*((?:(?:zero|one|other)\s*\{[^{}]*\}\s*)+)\}/g;
  return template.replace(pluralPattern, (match, key: string, body: string) => {
    const raw = params[key];
    const numeric = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(numeric)) return match;

    const forms: Partial<Record<'zero' | 'one' | 'other', string>> = {};
    const branchPattern = /(zero|one|other)\s*\{([^{}]*)\}/g;
    let branchMatch: RegExpExecArray | null;
    while ((branchMatch = branchPattern.exec(body)) !== null) {
      forms[branchMatch[1] as 'zero' | 'one' | 'other'] = branchMatch[2];
    }

    const chosen =
      (numeric === 0 && forms.zero !== undefined ? forms.zero : undefined) ??
      (language === 'en-US' && Math.abs(numeric) === 1 ? forms.one : undefined) ??
      forms.other;

    if (chosen === undefined) return match;
    return chosen.replace(/#/g, String(numeric));
  });
}

export function formatMessage(
  key: MessageKey,
  language: ResolvedLanguage,
  params?: MessageParams,
): string {
  const template = MESSAGES[language][key];
  if (!params) return template;
  const withPlurals = template.includes(', plural,')
    ? interpolatePlurals(template, params, language)
    : template;
  return withPlurals.replace(/\{(\w+)\}/g, (match, token: string) =>
    token in params ? String(params[token]) : match,
  );
}

// Keep native diagnostic details out of English UI. Known actionable errors have localized text.
export function tAppError(detail: string | undefined, fallback: MessageKey): string {
  if (detail === 'AUTOSTART_REQUIRES_INSTALLED_BUILD') return t('api.autoStartDevOnly');
  return (getResolvedLanguage() === 'zh-CN' && detail) || t(fallback);
}

export function t(
  key: MessageKey,
  params?: MessageParams,
  language?: ResolvedLanguage,
): string {
  return formatMessage(key, language ?? getResolvedLanguage(), params);
}
