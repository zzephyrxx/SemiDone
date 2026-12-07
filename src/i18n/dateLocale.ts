import { format } from 'date-fns';
import { enUS, zhCN, type Locale } from 'date-fns/locale';
import { t } from './runtime';
import type { ResolvedLanguage } from '../types';

export function getDateFnsLocale(language: ResolvedLanguage): Locale {
  return language === 'en-US' ? enUS : zhCN;
}

export function getCalendarWeekdayHeaders(language: ResolvedLanguage): readonly string[] {
  return ([1, 2, 3, 4, 5, 6, 0] as const).map(day => t(`recurrence.dayShort${day}`, undefined, language));
}

export function formatPickerYearMonth(date: Date, language: ResolvedLanguage): string {
  return format(date, t('date.yearMonthPattern', undefined, language), { locale: getDateFnsLocale(language) });
}

export function formatPickerDayAria(date: Date, language: ResolvedLanguage): string {
  return format(date, t('date.fullDayPattern', undefined, language), { locale: getDateFnsLocale(language) });
}

export function formatHeaderDate(date: Date, language: ResolvedLanguage): string {
  return new Intl.DateTimeFormat(language, {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(date);
}

export function formatReleaseMonth(month: string, language: ResolvedLanguage): string {
  const [year, monthNumber] = month.split('.').map(Number);
  if (language === 'zh-CN' || !year || monthNumber < 1 || monthNumber > 12 || !monthNumber) return month;
  return new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(new Date(year, monthNumber - 1, 1));
}

export function formatShortDateTime(date: Date, language: ResolvedLanguage): string {
  return date.toLocaleString(language, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatLocalizedDate(date: Date, language: ResolvedLanguage): string {
  return date.toLocaleDateString(language);
}

export function formatLocalizedDateTime(date: Date, language: ResolvedLanguage): string {
  return date.toLocaleString(language);
}
