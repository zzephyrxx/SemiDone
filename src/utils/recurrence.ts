import type { RecurrenceRule } from '../types';
import { t } from '../i18n/runtime';

const WEEKDAY_KEYS = [
  'recurrence.dayFull0',
  'recurrence.dayFull1',
  'recurrence.dayFull2',
  'recurrence.dayFull3',
  'recurrence.dayFull4',
  'recurrence.dayFull5',
  'recurrence.dayFull6',
] as const;

export function formatRecurrenceText(recurrence: RecurrenceRule): string {
  const { interval, daysOfWeek, daysOfMonth } = recurrence;
  const separator = t('recurrence.listSeparator');

  switch (recurrence.type) {
    case 'day':
      return t('recurrence.everyDays', { interval });
    case 'week': {
      const days = daysOfWeek?.filter(day => WEEKDAY_KEYS[day]).map(day => t(WEEKDAY_KEYS[day]));
      return days?.length
        ? t('recurrence.everyWeeksOn', { interval, days: days.join(separator) })
        : t('recurrence.everyWeeks', { interval });
    }
    case 'month':
      return daysOfMonth?.length
        ? t('recurrence.everyMonthsOn', {
            interval,
            days: daysOfMonth.map(day => t('recurrence.monthDay', { day })).join(separator),
          })
        : t('recurrence.everyMonths', { interval });
  }
}
