import { useI18n } from '../../i18n';
import { useState } from 'react';
import { Paintbrush, Check } from '../../ui/icons';
import { GlassButton } from '../../ui/GlassButton';
import { ACCENT_PRESETS } from '../../utils/accentColor';
import ZenColorPicker from './ZenColorPicker';

export default function AccentColorControls({ value, onChange }: {
  value?: string; onChange: (color?: string) => void;
}) {
  const { t } = useI18n();
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState(value ?? '#3b82f6');
  return <div className="accent-color-controls appearance-setting-row">
    <div className="flex items-center gap-2">
      <Paintbrush className="h-5 w-5 text-violet-600 dark:text-violet-400" />
      <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{t('settings.appearance.accentTitle')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{t('settings.appearance.accentDesc')}</p></div>
    </div>
    <div className="accent-color-options">
      <button type="button" className="accent-color-default" aria-pressed={!value}
        onClick={() => { onChange(undefined); setCustomizing(false); }}>{t('settings.appearance.accentDefault')}</button>
      {ACCENT_PRESETS.map(({ name, color }) => <button key={color} type="button"
        className="accent-color-swatch" aria-label={t('settings.appearance.accentSwatchAria', { name: t(`settings.appearance.accentColor.${name}`) })} aria-pressed={value === color}
        style={{ '--swatch-color': color } as React.CSSProperties}
        onClick={() => { onChange(color); setCustomizing(false); }}>
        {value === color && <Check size={16} />}
      </button>)}
      <GlassButton aria-expanded={customizing} onClick={() => {
        setDraft(value ?? '#3b82f6'); setCustomizing(!customizing);
      }}>{value && !ACCENT_PRESETS.some(preset => preset.color === value) &&
        <span aria-hidden="true" className="mr-1.5 inline-block h-3 w-3 rounded-full" style={{ backgroundColor: value }} />}
        {t('settings.appearance.accentCustom')}
      </GlassButton>
    </div>
    {customizing && <div className="mt-3">
      <ZenColorPicker label={t('settings.appearance.accentTitle')} value={draft} onChange={setDraft} onClose={() => setCustomizing(false)} />
      <div className="mt-2 flex justify-end"><GlassButton onClick={() => {
        onChange(draft); setCustomizing(false);
      }}>{t('settings.appearance.accentApply')}</GlassButton></div>
    </div>}
  </div>;
}
