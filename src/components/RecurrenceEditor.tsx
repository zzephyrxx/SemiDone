import { useI18n } from '../i18n';
import NumberInput from './NumberInput';
import { useId, useRef, useState } from 'react';
import { Overlay } from '../ui/Overlay';
import type { RecurrenceRule, RecurrenceType } from '../types';
import { formatRecurrenceText } from '../utils/recurrence';

interface RecurrenceEditorProps {
  value?: RecurrenceRule;
  onChange: (value: RecurrenceRule | undefined) => void;
  buttonClassName?: string;
}

function createRule(type: RecurrenceType): RecurrenceRule {
  if (type === 'week') return { type, interval: 1, daysOfWeek: [1] };
  if (type === 'month') return { type, interval: 1, daysOfMonth: [1] };
  return { type, interval: 1 };
}

export function RecurrenceEditor({
  value,
  onChange,
  buttonClassName = 'w-full px-3 py-2 text-right bg-background border border-border rounded-lg hover:bg-muted transition-colors text-foreground text-sm',
}: RecurrenceEditorProps) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const dialogId = useId();

  const toggleWeekday = (day: number) => {
    if (value?.type !== 'week') return;
    const currentDays = value.daysOfWeek ?? [];
    const daysOfWeek = currentDays.includes(day)
      ? currentDays.filter((currentDay) => currentDay !== day)
      : [...currentDays, day].sort((a, b) => a - b);
    if (daysOfWeek.length > 0) onChange({ ...value, daysOfWeek });
  };

  const toggleMonthDay = (day: number) => {
    if (value?.type !== 'month') return;
    const currentDays = value.daysOfMonth ?? [];
    const daysOfMonth = currentDays.includes(day)
      ? currentDays.filter((currentDay) => currentDay !== day)
      : [...currentDays, day].sort((a, b) => a - b);
    if (daysOfMonth.length > 0) onChange({ ...value, daysOfMonth });
  };

  return (
    <div className="relative">
      <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={isOpen} aria-controls={isOpen ? dialogId : undefined}
        onClick={() => setIsOpen((open) => !open)} className={buttonClassName}>
        {value ? formatRecurrenceText(value) : t('recurrence.noRepeat')}
      </button>

      <Overlay label={t('recurrence.dialogLabel')} open={isOpen} onClose={() => setIsOpen(false)} returnFocus={button} anchor={button} dialogClassName="ui-overlay-dialog--recurrence">
          <div id={dialogId} className="p-4">
            <div className="space-y-4">
              <div className="text-sm font-medium text-foreground">{t('recurrence.dialogLabel')}</div>

              <div className="flex space-x-2">
                {(['day', 'week', 'month'] as RecurrenceType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => onChange(createRule(type))}
                    className={`flex-1 px-2 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                      value?.type === type
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    {type === 'day' ? t('recurrence.unitDay') : type === 'week' ? t('recurrence.unitWeek') : t('recurrence.unitMonth')}
                  </button>
                ))}
              </div>

              {value && (
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    {value.type === 'day' ? t('recurrence.intervalDayLabel') : value.type === 'week' ? t('recurrence.intervalWeekLabel') : t('recurrence.intervalMonthLabel')}
                  </label>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm text-muted-foreground">{t('recurrence.everyPrefix')}</span>
                    <NumberInput label={value.type === 'day' ? t('recurrence.intervalDayLabel') : value.type === 'week' ? t('recurrence.intervalWeekLabel') : t('recurrence.intervalMonthLabel')}
                      min={1} max={99} value={value.interval} className="w-16"
                      onValueChange={interval => onChange({ ...value, interval: Number.parseInt(interval, 10) || 1 })} />
                    <span className="text-sm text-muted-foreground">
                      {t(`recurrence.intervalUnit.${value.type}`, { count: value.interval })}
                    </span>
                  </div>
                </div>
              )}

              {value?.type === 'week' && (
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">{t('recurrence.selectWeekdays')}</label>
                  <div className="flex flex-wrap gap-1">
                    {([0, 1, 2, 3, 4, 5, 6] as const).map(index => (
                      <button
                        key={index}
                        title={t(`recurrence.dayFull${index}`)}
                        aria-pressed={value.daysOfWeek?.includes(index) ?? false}
                        type="button"
                        onClick={() => toggleWeekday(index)}
                        className={`w-8 h-8 rounded-md border text-xs font-medium transition-colors ${
                          value.daysOfWeek?.includes(index)
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:bg-muted'
                        }`}
                      >
                        {t(`recurrence.dayShort${index}`)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {value?.type === 'month' && (
                <div>
                  <label className="block text-xs text-muted-foreground mb-2">{t('recurrence.selectMonthDays')}</label>
                  <div className="grid grid-cols-7 gap-1 p-3 bg-background border border-border rounded-lg">
                    {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleMonthDay(day)}
                        className={`w-8 h-8 rounded-md border text-xs font-medium transition-colors ${
                          value.daysOfMonth?.includes(day)
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:bg-muted'
                        }`}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                  {!!value.daysOfMonth?.length && (
                    <div className="mt-2 text-xs text-muted-foreground">
                      {t('recurrence.selectedMonthDays', { days: value.daysOfMonth.map(day => t('recurrence.monthDay', { day })).join(t('recurrence.listSeparator')) })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => {
                    onChange(undefined);
                    setIsOpen(false);
                  }}
                  className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors"
                >
                  {t('common.clear')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-3 py-1.5 text-sm bg-primary text-primary-foreground hover:bg-primary/90 rounded transition-colors font-medium"
                >
                  {t('common.confirm')}
                </button>
              </div>
            </div>
          </div>
      </Overlay>
    </div>
  );
}

export default RecurrenceEditor;
