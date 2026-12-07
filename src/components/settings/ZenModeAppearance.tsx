import { useI18n } from '../../i18n';
import { useId, useRef, useState } from 'react';
import { RotateCcw } from '../../ui/icons';
import NumberStepper from './NumberStepper';
import ZenColorPicker from './ZenColorPicker';
import type { ZenModeSettings } from '../../types';
import { DEFAULT_ZEN_MODE_SETTINGS, zenModeStyle } from '../../utils/zenModeSettings';

interface Props {
  settings: ZenModeSettings;
  onChange: (updates: Partial<ZenModeSettings>) => void;
}

const COLORS = [
  { key: 'textColor', label: 'settings.zen.textColor' },
  { key: 'rowColor', label: 'settings.zen.rowColor' },
  { key: 'backgroundColor', label: 'settings.zen.backgroundColor' },
] as const;

export default function ZenModeAppearance({ settings, onChange }: Props) {
  const { t } = useI18n();
  const [editingColor, setEditingColor] = useState<{ key: (typeof COLORS)[number]['key']; label: (typeof COLORS)[number]['label'] } | null>(null);
  const editorId = useId();
  const colorButtons = useRef<Partial<Record<(typeof COLORS)[number]['key'], HTMLButtonElement | null>>>({});
  const closePicker = () => {
    if (editingColor) colorButtons.current[editingColor.key]?.focus();
    setEditingColor(null);
  };
  return (
    <div className="zen-appearance">
      <div className="zen-number-grid">
        <NumberStepper label={t('settings.zen.fontSize')} min={12} max={28} value={settings.fontSize} suffix=" px"
          onChange={(fontSize) => onChange({ fontSize })} />
        <NumberStepper label={t('settings.zen.panelTransparency')} min={0} max={100} value={100 - settings.backgroundOpacity} suffix="%"
          onChange={(transparency) => onChange({ backgroundOpacity: 100 - transparency })} />
        <NumberStepper label={t('settings.zen.rowTransparency')} min={0} max={100} value={100 - settings.rowOpacity} suffix="%"
          onChange={(transparency) => onChange({ rowOpacity: 100 - transparency })} />
      </div>
      <div className="zen-color-grid">
        {COLORS.map(({ key, label }) => (
          <div key={key} className="zen-color-field">
            <span className="zen-color-label">{t(label)}</span>
            <button type="button" className="zen-color-trigger" aria-label={t(label)}
              ref={(element) => { colorButtons.current[key] = element; }}
              aria-expanded={editingColor?.key === key} aria-controls={editingColor?.key === key ? editorId : undefined}
              onClick={() => setEditingColor((current) => current?.key === key ? null : { key, label })}>
              <span style={{ backgroundColor: settings[key] }} />
            </button>
            <span className="zen-color-value">{settings[key].toUpperCase()}</span>
          </div>
        ))}
      </div>
      {editingColor && <div id={editorId} className="zen-color-editor">
        <ZenColorPicker key={editingColor.key} label={t(editingColor.label)} value={settings[editingColor.key]}
          onChange={(color) => onChange({ [editingColor.key]: color })} onClose={closePicker} />
      </div>}
      <div className="zen-preview-checker" aria-label={t('settings.zen.previewAria')}>
        <div className="zen-preview" style={zenModeStyle(settings)}>
          <div className="zen-preview-row zen-task-row"><div className="zen-task-content">
            <span className="zen-task-toggle" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="1.5" y="1.5" width="17" height="17" rx="4" />
            </svg></span>
            <span className="zen-task-title">{t('settings.zen.previewSample')}</span>
          </div></div>
        </div>
      </div>
      <div className="zen-appearance-footer">
        <span>{t('settings.zen.transparencyHint')}</span>
        <button type="button" onClick={() => onChange({
          fontSize: DEFAULT_ZEN_MODE_SETTINGS.fontSize,
          textColor: DEFAULT_ZEN_MODE_SETTINGS.textColor,
          rowColor: DEFAULT_ZEN_MODE_SETTINGS.rowColor,
          backgroundColor: DEFAULT_ZEN_MODE_SETTINGS.backgroundColor,
          backgroundOpacity: DEFAULT_ZEN_MODE_SETTINGS.backgroundOpacity,
          rowOpacity: DEFAULT_ZEN_MODE_SETTINGS.rowOpacity,
        })}>
          <RotateCcw size={12} /> {t('common.reset')}</button>
      </div>
    </div>
  );
}
