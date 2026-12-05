import { format } from 'date-fns';
import { enUS, zhCN, type Locale } from 'date-fns/locale';
import type { ResolvedLanguage } from '../types';

export function getDateFnsLocale(language: ResolvedLanguage): Locale {
  return language === 'en-US' ? enUS : zhCN;
}

export function getCalendarWeekdayHeaders(language: ResolvedLanguage): readonly string[] {
  return language === 'en-US'
    ? (['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const)
    : (['一', '二', '三', '四', '五', '六', '日'] as const);
}

export function formatPickerYearMonth(date: Date, language: ResolvedLanguage): string {
  return language === 'en-US'
    ? format(date, 'MMMM yyyy', { locale: enUS })
    : format(date, 'yyyy年M月', { locale: zhCN });
}

export function formatPickerDayAria(date: Date, language: ResolvedLanguage): string {
  return language === 'en-US'
    ? format(date, 'MMMM d, yyyy', { locale: enUS })
    : format(date, 'yyyy年M月d日', { locale: zhCN });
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
