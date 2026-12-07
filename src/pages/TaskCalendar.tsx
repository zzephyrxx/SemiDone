import { Surface } from '../ui/Surface';
import { useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  addWeeks,
  eachDayOfInterval,
  format,
  isSameDay,
  isToday,
  type Locale,
} from 'date-fns';
import { formatPickerYearMonth, getCalendarWeekdayHeaders, useI18n } from '../i18n';
import { ChevronLeft, ChevronRight, CheckCircle2 } from '../ui/icons';
import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import type { ResolvedLanguage, Task } from '../types';
import { useTaskStore } from '../store/taskStore';
import {
  buildMonthCalendar,
  getCompletedTasksInPeriod,
  getPeriodBounds,
  getTaskCompletionDate,
  toLocalDateKey,
  type TaskCalendarCell,
  type TaskCalendarView,
} from '../utils/taskCalendar';

function periodLabel(
  view: TaskCalendarView, anchor: Date, language: ResolvedLanguage, dayFormat: string, locale: Locale,
): string {
  if (view === 'month') return formatPickerYearMonth(anchor, language);
  const { start, end } = getPeriodBounds('week', anchor);
  return `${format(start, dayFormat, { locale })} - ${format(end, dayFormat, { locale })}`;
}

function changePeriod(view: TaskCalendarView, anchor: Date, direction: -1 | 1): Date {
  if (view === 'week') return addWeeks(anchor, direction);
  return addMonths(anchor, direction);
}

function buildPeriodCells(view: TaskCalendarView, anchor: Date, tasks: Task[]): TaskCalendarCell[] {
  if (view === 'month') return buildMonthCalendar(anchor, tasks);
  const bounds = getPeriodBounds(view, anchor);
  return eachDayOfInterval(bounds).map((date) => {
    const dayTasks = getCompletedTasksInPeriod(tasks, 'day', date);
    return {
      date,
      key: toLocalDateKey(date),
      count: dayTasks.length,
      tasks: dayTasks,
      inCurrentMonth: true,
    };
  });
}

function completionDensityClass(count: number): string {
  if (count >= 5) return 'bg-primary/30 border-primary/50';
  if (count >= 3) return 'bg-primary/20 border-primary/40';
  if (count >= 1) return 'bg-primary/10 border-primary/30';
  return 'bg-card border-border/70 hover:bg-accent/70';
}

interface TaskCalendarContentProps {
  tasks: Task[];
  initialAnchor?: Date;
}

export function TaskCalendarContent({ tasks, initialAnchor = new Date() }: TaskCalendarContentProps) {
  const { t, resolvedLanguage, dateLocale } = useI18n();
  const dayFormat = t('date.monthDayPattern');
  const [view, setView] = useState<TaskCalendarView>(() => {
    try { return localStorage.getItem('semidone-calendar-view') === 'month' ? 'month' : 'week'; }
    catch { return 'week'; }
  });
  useEffect(() => {
    try { localStorage.setItem('semidone-calendar-view', view); }
    catch { /* A disabled/full WebView store must not prevent changing views. */ }
  }, [view]);
  const [anchor, setAnchor] = useState(() => initialAnchor);
  const completedTasks = useMemo(
    () => getCompletedTasksInPeriod(tasks, view, anchor),
    [anchor, tasks, view],
  );
  const cells = useMemo(() => buildPeriodCells(view, anchor, tasks), [anchor, tasks, view]);
  const maximumCount = Math.max(1, ...cells.map(cell => cell.count));

  return (
    <div className="workspace-page calendar-page min-h-full bg-background text-foreground">
      <h1 className="sr-only">{t('calendar.title')}</h1>
      <div className="mx-auto max-w-2xl space-y-3">
        <Surface as="section" className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-4">
            <div>
              <div className="calendar-view-switch mb-1 rounded-lg border border-border bg-muted/50" role="group" aria-label={t('calendar.views')}>
                {(['week', 'month'] as const).map(option => (
                  <button key={option} type="button" aria-label={t(option === 'week' ? 'calendar.weekView' : 'calendar.monthView')} aria-pressed={view === option}
                    onClick={() => setView(option)}
                    className={`min-w-10 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${view === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                    {t(option === 'week' ? 'calendar.week' : 'calendar.month')}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t('calendar.intro')}</p>
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-muted-foreground">{t(view === 'week' ? 'calendar.completedWeek' : 'calendar.completedMonth')}</div>
              <div className="calendar-numeric font-mono text-3xl font-bold tabular-nums text-foreground">
                {completedTasks.length}
                <span className="ml-1 text-xs font-medium text-muted-foreground">{t('calendar.itemUnit', { count: completedTasks.length })}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-3">
            <button
              type="button"
              aria-label={t(view === 'week' ? 'calendar.previousWeek' : 'calendar.previousMonth')}
              title={t(view === 'week' ? 'calendar.previousWeek' : 'calendar.previousMonth')}
              onClick={() => setAnchor(current => changePeriod(view, current, -1))}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              title={t('calendar.goToToday')}
              aria-label={t('calendar.goToToday')}
              onClick={() => setAnchor(new Date())}
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {periodLabel(view, anchor, resolvedLanguage, dayFormat, dateLocale)}
            </button>
            <button
              type="button"
              aria-label={t(view === 'week' ? 'calendar.nextWeek' : 'calendar.nextMonth')}
              title={t(view === 'week' ? 'calendar.nextWeek' : 'calendar.nextMonth')}
              onClick={() => setAnchor(current => changePeriod(view, current, 1))}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-7 border-y border-border/70 bg-muted/30 px-2 py-2">
            {getCalendarWeekdayHeaders(resolvedLanguage).map(label => (
              <div key={label} className="text-center text-[11px] font-semibold text-muted-foreground">
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 p-2">
            {cells.map(cell => {
              const density = cell.count / maximumCount;
              const label = t('calendar.cellLabel', { date: format(cell.date, dayFormat, { locale: dateLocale }), count: cell.count });
              return (
                <button
                  key={cell.key}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    setAnchor(cell.date);
                  }}
                  className={`relative flex min-h-14 flex-col rounded-xl border p-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${
                    completionDensityClass(cell.count)
                  } ${!cell.inCurrentMonth ? 'opacity-35' : ''} ${isSameDay(cell.date, anchor) ? 'ring-2 ring-primary/50' : ''}`}
                >
                  <span className={`calendar-day-number text-xs font-semibold tabular-nums ${isToday(cell.date) ? 'text-primary' : 'text-foreground'}`}>
                    {format(cell.date, 'd', { locale: dateLocale })}
                  </span>
                  <span className="calendar-numeric mt-auto font-mono text-sm font-bold tabular-nums text-foreground">
                    {cell.count > 0 ? t('calendar.cellCount', { count: cell.count }) : '—'}
                  </span>
                  {cell.count > 0 && (
                    <span
                      className="absolute bottom-1 left-2 right-2 h-0.5 rounded-full bg-primary"
                      style={{ opacity: 0.35 + density * 0.65 }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </Surface>

        <Surface as="section" className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">{t(view === 'week' ? 'calendar.tasksWeek' : 'calendar.tasksMonth')}</h2>
            <span className="text-xs text-muted-foreground">{t('calendar.total', { count: completedTasks.length })}</span>
          </div>
          {completedTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              {t('calendar.empty')}
            </div>
          ) : (
            <div className="space-y-2">
              {completedTasks.map(task => {
                const completedAt = getTaskCompletionDate(task);
                return (
                  <Link
                    key={task.id}
                    to={`/task/${task.id}`}
                    className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/60 px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-accent/60"
                  >
                    <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
                    <span className="calendar-task-title min-w-0 flex-1 truncate text-sm font-medium text-foreground">{task.title}</span>
                    <time className="calendar-numeric flex-shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {completedAt ? format(completedAt, t('date.monthDayTimePattern'), { locale: dateLocale }) : ''}
                    </time>
                  </Link>
                );
              })}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}

export default function TaskCalendar() {
  const { tasks, loading, loadTasks } = useTaskStore(
    useShallow(state => ({
      tasks: state.tasks,
      loading: state.loading,
      loadTasks: state.loadTasks,
    })),
  );

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  if (loading && tasks.length === 0) {
    return (
      <div className="flex min-h-full items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
      </div>
    );
  }

  return <TaskCalendarContent tasks={tasks} />;
}
