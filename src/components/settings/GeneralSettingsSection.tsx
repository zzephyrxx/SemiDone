import { useI18n } from '../../i18n';
import { Surface } from '../../ui/Surface';
import {
  Circle,
  Globe,
  Minimize2,
  Power,
  Rocket,
  SlidersHorizontal,
  Sparkles,
} from '../../ui/icons';
import type { LanguageSetting, Settings } from '../../types';
import { SettingSwitch, SettingTile } from './SettingPrimitives';

interface GeneralSettingsSectionProps {
  settings: Settings;
  onLanguageChange?: (language: LanguageSetting) => void;
  onToggleAutoStart: () => void;
  autoStartAvailable?: boolean;
  onToggleCapsuleMode: () => void;
  onCloseToTrayChange?: (enabled: boolean) => void;
  onAnimationsChange?: (enabled: boolean) => void;
  onFloatingBallAnimationChange?: (enabled: boolean) => void;
}

export default function GeneralSettingsSection({
  settings,
  onLanguageChange,
  onToggleAutoStart,
  autoStartAvailable = true,
  onToggleCapsuleMode,
  onCloseToTrayChange,
  onAnimationsChange,
  onFloatingBallAnimationChange,
}: GeneralSettingsSectionProps) {
  const { t } = useI18n();
  return (
    <Surface
      as="section"
      htmlRole="region"
      aria-labelledby="general-settings-title"
      className="settings-section card card-shadow rounded-2xl p-3"
    >
      <div className="mb-3 flex items-center gap-2 px-1">
        <SlidersHorizontal className="h-4 w-4 text-blue-500" />
        <h2 id="general-settings-title" className="text-base font-semibold text-foreground">
          {t('settings.general.title')}
        </h2>
      </div>

      <div className="appearance-grid appearance-rows">
        <SettingTile
          icon={<Globe className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
          iconClass="bg-blue-500/10"
          title={t('settings.general.languageTitle')}
          description={t('settings.general.languageDesc')}
          control={(
            <select
              className="max-w-[55%] shrink-0 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              aria-label={t('settings.general.languageAria')}
              value={settings.language ?? 'system'}
              onChange={(event) => onLanguageChange?.(event.target.value as LanguageSetting)}
            >
              <option value="system">{t('settings.general.languageSystem')}</option>
              <option value="zh-CN">{t('settings.general.languageZhCN')}</option>
              <option value="en-US">{t('settings.general.languageEnUS')}</option>
            </select>
          )}
        />
        <SettingTile
          icon={<Rocket className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
          iconClass="bg-emerald-500/10"
          title={t('settings.general.autoStartTitle')}
          description={autoStartAvailable ? t('settings.general.autoStartDesc') : t('settings.general.autoStartDevDesc')}
          control={(
            <SettingSwitch
              label={t('settings.general.autoStartAria')}
              checked={settings.autoStart ?? false}
              onChange={onToggleAutoStart}
              disabled={!autoStartAvailable}
              accentClass="bg-emerald-500"
            />
          )}
        />

        <SettingTile
          icon={<Minimize2 className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />}
          iconClass="bg-primary/10"
          title={t('settings.general.closeToTrayTitle')}
          description={t('settings.general.closeToTrayDesc')}
          control={(
            <SettingSwitch
              label={t('settings.general.closeToTrayAria')}
              checked={settings.closeToTray !== false}
              onChange={() => onCloseToTrayChange?.(settings.closeToTray === false)}
              accentClass="bg-primary"
            />
          )}
        />

        <SettingTile
          icon={<Circle className="h-5 w-5 text-violet-600 dark:text-violet-400" />}
          iconClass="bg-violet-500/10"
          title={t('settings.general.floatingBallTitle')}
          description={t('settings.general.floatingBallDesc')}
          control={(
            <div className="flex shrink-0 items-center gap-2">
              {settings.useCapsuleMode && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{t('settings.general.floatingBallAnimLabel')}</span>
                  <button
                    type="button"
                    aria-label={t('settings.general.floatingBallAnimAria')}
                    aria-pressed={settings.floatingBallAnimationEnabled !== false}
                    onClick={() =>
                      onFloatingBallAnimationChange?.(settings.floatingBallAnimationEnabled === false)
                    }
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                      settings.floatingBallAnimationEnabled !== false
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    <Power className="h-4 w-4" />
                  </button>
                </div>
              )}
              <SettingSwitch
                label={t('settings.general.floatingBallAria')}
                checked={settings.useCapsuleMode ?? false}
                onChange={onToggleCapsuleMode}
                accentClass="bg-violet-500"
              />
            </div>
          )}
        />

        <SettingTile
          icon={<Sparkles className="h-5 w-5 text-amber-600 dark:text-amber-400" />}
          iconClass="bg-primary/10"
          title={t('settings.general.animationsTitle')}
          description={t('settings.general.animationsDesc')}
          control={(
            <SettingSwitch
              label={t('settings.general.animationsAria')}
              checked={settings.animationsEnabled !== false}
              onChange={() => onAnimationsChange?.(settings.animationsEnabled === false)}
              accentClass="bg-primary"
            />
          )}
        />
      </div>
    </Surface>
  );
}
