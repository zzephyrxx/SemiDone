import { formatPickerDayAria, formatPickerYearMonth, getCalendarWeekdayHeaders, useI18n } from '../i18n';
import NumberInput from './NumberInput';
import { useLayoutEffect, useRef, useState } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isBefore, isSameDay, isSameMonth, isValid, parseISO, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from '../ui/icons';

interface Props { id: string; value: string; onConfirm: (value: string) => void; onCancel: () => void; onClear: () => void; inDialog?: boolean }

/** App-rendered controls avoid native date/time popup conflicts with window pinning. */
export default function InlineDueDatePicker({ id, value, onConfirm, onCancel, onClear, inDialog = false }: Props) {
  const { resolvedLanguage, t } = useI18n();
  const initial = value && isValid(parseISO(value)) ? parseISO(value) : new Date();
  const [selected, setSelected] = useState(initial);
  const [month, setMonth] = useState(() => startOfMonth(initial));
  const [hour, setHour] = useState(value ? format(initial, 'HH') : '09');
  const [minute, setMinute] = useState(value ? format(initial, 'mm') : '00');
  const root = useRef<HTMLElement>(null);
  const today = startOfDay(new Date());
  const validTime = /^\d{1,2}$/.test(hour) && Number(hour) <= 23 && /^\d{1,2}$/.test(minute) && Number(minute) <= 59;
  const valid = validTime && !isBefore(startOfDay(selected), today);
  const confirm = () => { if (valid) onConfirm(`${format(selected, 'yyyy-MM-dd')}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`); };
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });

  useLayoutEffect(() => { root.current?.scrollIntoView?.({ block: 'nearest' }); }, []);

  return <section ref={root} id={id} role="group" aria-label={t('dueDate.dialogLabel')} className={`due-date-picker space-y-3 ${inDialog ? 'p-4' : 'mt-2 rounded-lg border border-border bg-card p-3'}`}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); }
      else if (event.key === 'Enter' && (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey)) {
        event.preventDefault(); event.stopPropagation(); confirm();
      }
    }}>
    {inDialog && <h3 className="text-sm font-medium">{t('dueDate.dialogLabel')}</h3>}
    <div className="flex items-center justify-between gap-2">
      <button type="button" aria-label={t('dueDate.prevMonth')} className="p-1 rounded hover:bg-muted" onClick={() => setMonth(current => addMonths(current, -1))}><ChevronLeft size={16} /></button>
      <span className="text-sm font-medium" aria-live="polite">{formatPickerYearMonth(month, resolvedLanguage)}</span>
      <button type="button" aria-label={t('dueDate.nextMonth')} className="p-1 rounded hover:bg-muted" onClick={() => setMonth(current => addMonths(current, 1))}><ChevronRight size={16} /></button>
    </div>
    <div className="grid grid-cols-7 gap-1 text-center">
      {getCalendarWeekdayHeaders(resolvedLanguage).map(day => <span key={day} className="text-xs text-muted-foreground">{day}</span>)}
      {days.map(day => <button key={format(day, 'yyyy-MM-dd')} type="button" aria-label={formatPickerDayAria(day, resolvedLanguage)}
        aria-pressed={isSameDay(day, selected)} disabled={isBefore(startOfDay(day), today)}
        className={`min-h-7 rounded text-xs disabled:opacity-30 disabled:cursor-not-allowed ${isSameDay(day, selected) ? 'bg-primary text-primary-foreground' : isSameMonth(day, month) ? 'text-foreground hover:bg-muted' : 'text-muted-foreground hover:bg-muted'}`}
        onClick={() => { setSelected(day); setMonth(startOfMonth(day)); }}>{format(day, 'd')}</button>)}
    </div>
    <div className="flex items-center gap-2">
      <span className="mr-auto text-xs text-muted-foreground">{t('dueDate.timeLabel')}</span>
      <NumberInput label={t('dueDate.hourLabel')} min={0} max={23} value={hour} onValueChange={setHour} />
      <span aria-hidden="true">:</span>
      <NumberInput label={t('dueDate.minuteLabel')} min={0} max={59} value={minute} onValueChange={setMinute} />
    </div>
    <div className="flex justify-end gap-2 border-t border-border pt-2">
      <button type="button" className="px-3 py-1.5 text-sm rounded hover:bg-muted" onClick={onCancel}>{t('common.cancel')}</button>
      <button type="button" className="px-3 py-1.5 text-sm rounded hover:bg-muted" onClick={onClear}>{t('common.clear')}</button>
      <button type="button" className="px-3 py-1.5 text-sm rounded bg-primary text-primary-foreground disabled:opacity-50" disabled={!valid} onClick={confirm}>{t('common.confirm')}</button>
    </div>
  </section>;
}
