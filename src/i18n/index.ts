import { useCallback, useSyncExternalStore } from 'react';
import { useSettingsStore } from '../store/settingsStore';
import type { LanguageSetting } from '../types';
import { getDateFnsLocale } from './dateLocale';
import {
  formatMessage,
  normalizeLanguageSetting,
  resolveLanguage,
  type MessageParams,
} from './runtime';
import type { MessageKey } from './zh-CN';

export { enUSMessages } from './en-US';
export { zhCNMessages, type MessageKey } from './zh-CN';
export {
  formatMessage,
  getActiveLanguageSetting,
  getResolvedLanguage,
  getWindowTitle,
  normalizeLanguageSetting,
  resolveLanguage,
  setActiveLanguageSetting,
  syncDocumentLanguage,
  t,
  toFontLanguage,
  type MessageParams,
} from './runtime';
export {
  formatHeaderDate,
  formatLocalizedDate,
  formatLocalizedDateTime,
  formatPickerDayAria,
  formatPickerYearMonth,
  formatReleaseMonth,
  getCalendarWeekdayHeaders,
  getDateFnsLocale,
  formatShortDateTime,
} from './dateLocale';

function subscribeToSystemLanguage(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('languagechange', callback);
  return () => window.removeEventListener('languagechange', callback);
}

export function useI18n() {
  const rawLanguage = useSettingsStore((state) => state.settings.language);
  const language: LanguageSetting = normalizeLanguageSetting(rawLanguage);
  const resolvedLanguage = useSyncExternalStore(subscribeToSystemLanguage, () => resolveLanguage(language));

  const translate = useCallback(
    (key: MessageKey, params?: MessageParams) => formatMessage(key, resolvedLanguage, params),
    [resolvedLanguage],
  );

  const dateLocale = getDateFnsLocale(resolvedLanguage);

  return {
    language,
    resolvedLanguage,
    t: translate,
    dateLocale,
  };
}
