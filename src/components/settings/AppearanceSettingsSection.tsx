import { useI18n } from '../../i18n';
import { isAppStore } from '../../platform/distribution';
import { isMacOS } from '../../platform/runtime';
import { Surface } from '../../ui/Surface';
import {
  Droplet,
  Moon,
  Palette,
  SquareDashed,
  Sun,
} from '../../ui/icons';
import { type ReactElement } from 'react';
import type { AppLanguage, FontConfig, LiquidGlassSettings, Settings, Theme } from '../../types';
import AccentColorControls from './AccentColorControls';
import FontSettingsControls from './FontSettingsControls';
import GlassControls from './GlassControls';
import { FontSizeControls } from './InterfaceControls';
import { SettingSwitch, SettingTile } from './SettingPrimitives';

interface AppearanceSettingsSectionProps {
  settings: Settings;
  language?: AppLanguage;
  onThemeChange: (theme: Theme) => void;
  onAccentColorChange?: (color?: string) => void;
  onLiquidGlassChange: (updates: Partial<LiquidGlassSettings>) => void;
  onFontScaleChange?: (value: number) => void;
  onFontConfigChange?: (config: FontConfig) => void;
  onWindowShadowChange?: (enabled: boolean) => void;
}

const THEMES: Theme[] = ['light', 'dark'];

function themeIcon(theme: Theme): ReactElement {
  if (theme === 'dark') return <Moon className="h-3.5 w-3.5 text-blue-400" />;
  return <Sun className="h-3.5 w-3.5 text-amber-500" />;
}

export default function AppearanceSettingsSection({
  settings,
  language,
  onThemeChange,
  onAccentColorChange,
  onLiquidGlassChange,
  onFontScaleChange,
  onFontConfigChange,
  onWindowShadowChange,
}: AppearanceSettingsSectionProps) {
  const { t } = useI18n();
  const themeName = (theme: Theme) => t(theme === 'dark' ? 'settings.appearance.themeDark' : 'settings.appearance.themeLight');
  return (
    <Surface
      as="section"
      htmlRole="region"
      aria-labelledby="appearance-settings-title"
      className="settings-section card card-shadow rounded-2xl p-3"
    >
      <div className="mb-3 flex items-center gap-2 px-1">
        <Palette className="h-4 w-4 text-violet-500" />
        <h2 id="appearance-settings-title" className="text-base font-semibold text-foreground">
          {t('settings.appearance.title')}
        </h2>
      </div>

      <div className="appearance-grid appearance-rows">
        <div className="theme-picker appearance-setting-row">
          <div className="mb-2 flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10">
              <Palette className="h-4 w-4 text-blue-500" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">{t('settings.appearance.themeTitle')}</p>
            </div>
          </div>
          <div className="theme-options">
            {THEMES.map((theme) => (
              <button
                type="button"
                key={theme}
                onClick={() => onThemeChange(theme)}
                aria-label={t('settings.appearance.themeButtonAria', { theme: themeName(theme) })}
                aria-pressed={settings.theme === theme}
                className={`theme-option ${settings.theme === theme ? 'is-selected' : ''}`}
              >
                <span className={`theme-miniature theme-miniature--${theme}`} aria-hidden="true">
                  <span className="theme-miniature-nav"><i /><i /><i /></span>
                  <span className="theme-miniature-content"><i /><span><i /><i /><i /></span><i /><i /></span>
                </span>
                <span className="theme-option-label">
                  {themeIcon(theme)}
                  <span>{themeName(theme)}</span>
                  <span className="theme-selection-dot" />
                </span>
              </button>
            ))}
          </div>
        </div>

        <AccentColorControls
          value={settings.accentColor}
          onChange={color => onAccentColorChange?.(color)}
        />

        <div className="appearance-setting-row glass-settings-row">
          <div className="flex items-center gap-3">
            <div className="settings-row-icon flex h-5 w-5 shrink-0 items-center justify-center">
              <Droplet className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{t('settings.appearance.liquidGlassTitle')}</p>
              <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{t('settings.appearance.liquidGlassDesc')}</p>
            </div>
            <SettingSwitch
              label={t('settings.appearance.liquidGlassAria')}
              checked={settings.liquidGlass.enabled}
              onChange={() => {
                onLiquidGlassChange({ enabled: !settings.liquidGlass.enabled });
              }}
              accentClass="bg-cyan-600 dark:bg-cyan-500"
            />
          </div>

          {settings.liquidGlass.enabled && (
            <GlassControls settings={settings.liquidGlass} onCommit={onLiquidGlassChange} />
          )}
        </div>

        {isMacOS && (
          <SettingTile
            icon={<SquareDashed className="h-5 w-5 text-slate-500" />}
            iconClass="bg-slate-500/10"
            title={t('settings.appearance.windowShadowTitle')}
            description={t('settings.appearance.windowShadowDesc')}
            control={(
              <SettingSwitch
                label={t('settings.appearance.windowShadowAria')}
                checked={settings.windowShadowEnabled ?? isAppStore}
                onChange={() =>
                  onWindowShadowChange?.(!(settings.windowShadowEnabled ?? isAppStore))
                }
                accentClass="bg-primary"
              />
            )}
          />
        )}

        <FontSizeControls
          value={settings.fontScale ?? 100}
          onCommit={value => onFontScaleChange?.(value)}
        />

        <FontSettingsControls
          value={settings.fontConfig}
          language={language}
          onChange={config => onFontConfigChange?.(config)}
        />
      </div>
    </Surface>
  );
}
