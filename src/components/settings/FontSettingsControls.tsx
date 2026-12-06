import { useId, useRef, useState } from 'react';
import { toFontLanguage, useI18n } from '../../i18n';
import type { AppLanguage, FontConfig } from '../../types';
import { RotateCcw, Type, X } from '../../ui/icons';
import { Overlay } from '../../ui/Overlay';
import { Select } from '../../ui/Select';
import {
  EN_FONT_OPTIONS,
  ZH_FONT_OPTIONS,
  cloneDefaultFontConfig,
  isDefaultFontConfig,
  normalizeFontConfig,
  resolveFontCssVariables,
} from '../../utils/fontConfig';
import { SettingTile } from './SettingPrimitives';

interface FontSettingsControlsProps {
  value?: FontConfig;
  language?: AppLanguage;
  onChange: (config: FontConfig) => void;
}

export default function FontSettingsControls({ value, language, onChange }: FontSettingsControlsProps) {
  const { resolvedLanguage, t } = useI18n();
  const config = normalizeFontConfig(value);
  const showChinese = (language ?? toFontLanguage(resolvedLanguage)) === 'zh';
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const close = () => setOpen(false);
  const isDefault = isDefaultFontConfig(config);
  const title = t('settings.appearance.fontsTitle');
  const resetLabel = t('settings.appearance.fontsReset');
  const closeLabel = t('common.close');
  const zhOptions = ZH_FONT_OPTIONS.map(option => ({
    value: option.id,
    label: t(`settings.appearance.zhFont.${option.id}`),
    fontFamily: option.previewFontFamily,
  }));
  const enOptions = EN_FONT_OPTIONS.map(option => ({
    value: option.id,
    label: t(`settings.appearance.enFont.${option.id}`),
    fontFamily: option.previewFontFamily,
  }));
  const summary = [
    ...(showChinese ? [zhOptions.find(option => option.value === config.zh)?.label] : []),
    enOptions.find(option => option.value === config.en)?.label,
    enOptions.find(option => option.value === config.numeric)?.label,
  ];
  const summaryText = new Set(summary).size === 1 ? summary[0] : summary.join(' · ');
  const fonts = resolveFontCssVariables(config);

  return (
    <>
      <SettingTile
        icon={<Type className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />}
        iconClass="bg-primary/10"
        title={title}
        description={<span className="block truncate" title={summaryText}>{summaryText}</span>}
        control={
          <button ref={trigger} type="button" className="glass-action-button shrink-0"
            aria-haspopup="dialog" onClick={() => setOpen(true)}>
            {t('settings.appearance.fontsConfigure')}
          </button>
        }
      />
      <Overlay open={open} onClose={close} returnFocus={trigger} ariaLabelledBy={titleId} material="frosted"
        dialogClassName="ui-overlay-dialog--fonts">
        <div className="font-settings-dialog">
          <div className="font-settings-dialog-header">
            <h2 id={titleId}>{title}</h2>
            <span title={resetLabel}>
              <button type="button" aria-label={resetLabel} disabled={isDefault}
                onClick={() => onChange(cloneDefaultFontConfig())}>
                <RotateCcw size={15} aria-hidden="true" />
              </button>
            </span>
            <button type="button" title={closeLabel} aria-label={closeLabel} onClick={close}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="font-settings-fields">
            {showChinese && (
              <div>
                <span>{t('settings.appearance.fontsZhField')}</span>
                <Select label={t('settings.appearance.fontsZhField')} value={config.zh} options={zhOptions}
                  onChange={zh => onChange({ ...config, zh })} />
              </div>
            )}
            <div>
              <span>{t('settings.appearance.fontsEnField')}</span>
              <Select label={t('settings.appearance.fontsEnField')} value={config.en} options={enOptions}
                onChange={en => onChange({ ...config, en })} />
            </div>
            <div>
              <span>{t('settings.appearance.fontsNumericField')}</span>
              <Select label={t('settings.appearance.fontsNumericField')} value={config.numeric} options={enOptions}
                onChange={numeric => onChange({ ...config, numeric })} />
            </div>
          </div>
          <div className="font-settings-preview" style={{ fontFamily: fonts['--font-ui'] }}>
            <strong>SemiDone</strong>
            <span>{t('settings.appearance.fontsPreview')}</span>
            <span className="font-settings-preview-numeric" style={{ fontFamily: fonts['--font-numeric'] }}>
              25:00 / 12
            </span>
          </div>
        </div>
      </Overlay>
    </>
  );
}
