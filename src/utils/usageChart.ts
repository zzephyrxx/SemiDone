import { format, isValid, parse } from 'date-fns';
import { getDateFnsLocale } from '../i18n/dateLocale';
import { getResolvedLanguage, t } from '../i18n/runtime';
import type { ResolvedLanguage } from '../types';

export interface UsagePoint { date: string; minutes: number; dayName?: string }
export const USAGE_LEVEL_BOUNDS = [0, 1, 3, 6, 12, 20, 24] as const;

export function formatUsageDate(key: string, language: ResolvedLanguage): string {
  const date = parse(key.replaceAll('-', '/'), 'yyyy/M/d', new Date());
  return isValid(date) ? date.toLocaleDateString(language) : key;
}
export function usageLevel(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return minutes <= 60 ? 1 : minutes <= 180 ? 2 : minutes <= 360 ? 3
    : minutes <= 720 ? 4 : minutes <= 1200 ? 5 : 6;
}
export function usageSeries(period: 'week' | 'month', source: Record<string, number>, now = new Date(), language = getResolvedLanguage()): UsagePoint[] {
  const locale = getDateFnsLocale(language);
  const dayFormat = t(period === 'week' ? 'date.weekdayPattern' : 'date.dayNumberPattern', undefined, language);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  else start.setDate(1);
  const result: UsagePoint[] = [];
  // Only elapsed days participate in averages and charts; future days are unknown.
  for (let date = new Date(start); date <= now; date.setDate(date.getDate() + 1)) {
    const key = date.toLocaleDateString('zh-CN');
    const value = source[key] ?? 0;
    result.push({ date: key, minutes: Number.isFinite(value) ? Math.max(0, Math.min(1440, value)) : 0,
      dayName: format(date, dayFormat, { locale }) });
  }
  return result;
}
export function chartGeometry(data: UsagePoint[]) {
  const maximum = Math.max(60, ...data.map(item => Number.isFinite(item.minutes) ? Math.max(0, item.minutes) : 0));
  const ceiling = Math.ceil(maximum / 4 / 15) * 15 * 4;
  const points = data.map((item, index) => ({ ...item,
    x: data.length === 1 ? 280 : 44 + index / Math.max(data.length - 1, 1) * 512,
    y: 182 - Math.min(ceiling, Math.max(0, Number.isFinite(item.minutes) ? item.minutes : 0)) / ceiling * 154,
  }));
  const line = points.map((point, i) => `${i === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  return { ceiling, points, line, area: points.length ? `${line} L ${points.at(-1)!.x} 182 L ${points[0].x} 182 Z` : '' };
}

/** GitHub-style columns: Monday at the top, one column per week. */
export function usageHeatmap(source: Record<string, number>, now = new Date(), weeks = 20, language = getResolvedLanguage()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(today);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7 - (weeks - 1) * 7);
  return Array.from({ length: weeks * 7 }, (_, index) => {
    const date = new Date(start); date.setDate(start.getDate() + index);
    const key = date.toLocaleDateString('zh-CN');
    const value = source[key];
    return { date: key, minutes: Number.isFinite(value) ? Math.max(0, Math.min(1440, value)) : 0,
      future: date > today, recorded: Number.isFinite(value),
      month: date.getDate() === 1 ? date.toLocaleDateString(language, { month: 'short' }) : '' };
  });
}
