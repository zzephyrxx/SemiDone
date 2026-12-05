import { toFontLanguage, useI18n } from '../../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw, Type } from '../../ui/icons';
import type { AppLanguage, EnFontId, FontConfig, FontScene, ZhFontId } from '../../types';
import {
  EN_FONT_OPTIONS,
  FONT_SCENES,
  ZH_FONT_OPTIONS,
  buildSceneFontFamily,
  cloneDefaultFontConfig,
  getEnFontOption,
  getZhFontOption,
  isDefaultFontConfig,
  normalizeFontConfig,
} from '../../utils/fontConfig';

export interface FontSettingsControlsProps {
  value?: FontConfig;
  language?: AppLanguage;
  onChange: (config: FontConfig) => void;
}

interface PickerOption<T extends string> {
  id: T;
  label: string;
  badge: 'builtin' | 'system';
  previewFontFamily: string;
}

interface FontPickerProps<T extends string> {
  fieldLabel: string;
  ariaLabel: string;
  value: T;
  options: readonly PickerOption<T>[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (value: T) => void;
}

function FontPicker<T extends string>({
  fieldLabel,
  ariaLabel,
  value,
  options,
  isOpen,
  onOpenChange,
  onSelect,
}: FontPickerProps<T>) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();
  const selected = options.find((option) => option.id === value) ?? options[0];

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onOpenChange(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onOpenChange]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        onOpenChange(true);
        return;
      }
      const currentIndex = options.findIndex((option) => option.id === value);
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = (currentIndex + delta + options.length) % options.length;
      onSelect(options[nextIndex].id);
    }
  };

  return (
    <div ref={containerRef} className={`font-picker ${isOpen ? 'is-open' : ''}`}>
      <span className="font-picker-field-label">{fieldLabel}</span>
      <button
        ref={triggerRef}
        type="button"
        className="font-picker-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => onOpenChange(!isOpen)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span
          className="font-picker-value"
          style={{ fontFamily: selected.previewFontFamily }}
        >
          {selected.label}
        </span>
        <ChevronDown size={14} className="font-picker-chevron" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="font-picker-menu"
        >
          {options.map((option) => {
            const isSelected = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`font-picker-option ${isSelected ? 'is-selected' : ''}`}
                onClick={() => {
                  onSelect(option.id);
                  onOpenChange(false);
                  triggerRef.current?.focus();
                }}
              >
                <span
                  className="font-picker-option-label"
                  style={{ fontFamily: option.previewFontFamily }}
                >
                  {option.label}
                </span>
                <span className="font-picker-option-meta">
                  <span
                    className={`font-picker-badge ${
                      option.badge === 'builtin' ? 'is-builtin' : ''
                    }`}
                  >
                    {t(option.badge === 'builtin' ? 'common.builtIn' : 'common.system')}
                  </span>
                  {isSelected && <Check size={13} className="font-picker-check" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function FontSettingsControls({
  value,
  language,
  onChange,
}: FontSettingsControlsProps) {
  const { resolvedLanguage, t } = useI18n();
  const config = normalizeFontConfig(value);
  const activeLanguage = language ?? toFontLanguage(resolvedLanguage);
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);
  const isDefault = isDefaultFontConfig(config);

  const updateSceneZh = (scene: FontScene, zh: ZhFontId) => {
    onChange({
      ...config,
      [scene]: {
        ...config[scene],
        zh,
      },
    });
  };

  const updateSceneEn = (scene: FontScene, en: EnFontId) => {
    onChange({
      ...config,
      [scene]: {
        ...config[scene],
        en,
      },
    });
  };

  const handleReset = () => {
    setOpenPickerKey(null);
    onChange(cloneDefaultFontConfig());
  };

  return (
    <div className="font-settings-controls appearance-setting-row">
      <div className="font-settings-header">
        <div className="flex min-w-0 items-center gap-3">
          <div className="settings-row-icon flex h-5 w-5 shrink-0 items-center justify-center">
            <Type className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">{t('settings.appearance.fontsTitle')}</p>
            <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
              {activeLanguage === 'en'
                ? t('settings.appearance.fontsDescEn')
                : t('settings.appearance.fontsDescZh')}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="interface-reset shrink-0"
          aria-label={t('settings.appearance.fontsReset')}
          disabled={isDefault}
          onClick={handleReset}
        >
          <RotateCcw size={12} aria-hidden="true" />
          {t('settings.appearance.fontsReset')}
        </button>
      </div>

      <div className="font-scene-grid">
        {FONT_SCENES.map((scene) => {
          const sceneLabel = t(`settings.appearance.fontScene.${scene.id}.label`);
          const selection = config[scene.id];
          const previewFamily = buildSceneFontFamily(selection);
          const zhKey = `${scene.id}:zh`;
          const enKey = `${scene.id}:en`;
          const currentZh = getZhFontOption(selection.zh);
          const currentEn = getEnFontOption(selection.en);

          return (
            <div key={scene.id} className="font-scene-card" data-font-scene={scene.id}>
              <div className="font-scene-card-head">
                <span className="font-scene-title">{sceneLabel}</span>
                <span className="font-scene-desc">{t(`settings.appearance.fontScene.${scene.id}.desc`)}</span>
              </div>

              <div
                className="font-scene-preview"
                data-testid={`font-preview-${scene.id}`}
                style={{
                  fontFamily: previewFamily,
                  ...(scene.tabularNums ? { fontVariantNumeric: 'tabular-nums' } : {}),
                }}
              >
                {activeLanguage === 'en' ? scene.previewEn : scene.previewZh}
              </div>

              <div
                className={`font-scene-pickers ${
                  activeLanguage === 'en' ? 'is-single' : ''
                }`}
              >
                {activeLanguage === 'zh' && (
                  <FontPicker
                    fieldLabel={t('settings.appearance.fontsZhField')}
                    ariaLabel={t('settings.appearance.fontsPickerAria', { scene: sceneLabel, field: t('settings.appearance.fontsZhField') })}
                    value={currentZh.id}
                    options={ZH_FONT_OPTIONS.map(option => ({ ...option, label: t(`settings.appearance.zhFont.${option.id}`) }))}
                    isOpen={openPickerKey === zhKey}
                    onOpenChange={(open) => setOpenPickerKey(open ? zhKey : null)}
                    onSelect={(nextZh) => updateSceneZh(scene.id, nextZh)}
                  />
                )}
                <FontPicker
                  fieldLabel={t('settings.appearance.fontsEnField')}
                  ariaLabel={t('settings.appearance.fontsPickerAria', { scene: sceneLabel, field: t('settings.appearance.fontsEnField') })}
                  value={currentEn.id}
                  options={EN_FONT_OPTIONS.map(option => ({ ...option, label: t(`settings.appearance.enFont.${option.id}`) }))}
                  isOpen={openPickerKey === enKey}
                  onOpenChange={(open) => setOpenPickerKey(open ? enKey : null)}
                  onSelect={(nextEn) => updateSceneEn(scene.id, nextEn)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
