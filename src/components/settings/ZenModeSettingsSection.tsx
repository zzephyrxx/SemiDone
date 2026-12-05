import { useI18n } from '../../i18n';
import { isAppStore } from '../../platform/distribution';
import { ChevronDown, SlidersHorizontal } from '../../ui/icons';
import { useState } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { normalizeZenModeSettings } from '../../utils/zenModeSettings';
import ZenModeAppearance from './ZenModeAppearance';
import ZenIcon from '../icons/ZenIcon';
import { Surface } from '../../ui/Surface';

export default function ZenModeSettingsSection() {
  const { t } = useI18n();
  const zenMode = useSettingsStore((state) => state.settings.zenMode);
  const setZenMode = useSettingsStore((state) => state.setZenMode);
  const settings = normalizeZenModeSettings(zenMode);
  const [expanded, setExpanded] = useState(false);
  return (
    <Surface role="dialog" htmlRole="region" aria-labelledby="zen-mode-settings-title" className="zen-settings-panel p-3">
      <div className={`flex items-center gap-3 px-1 ${settings.enabled ? 'mb-3' : ''}`}>
        <ZenIcon variant={settings.enabled ? 'on' : 'off'} size={22}
          className="text-primary" />
        <div className="min-w-0 flex-1">
          <h2 id="zen-mode-settings-title" className="text-base font-semibold text-foreground">{t('settings.zen.title')}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{isAppStore ? t('settings.zen.descAppStore') : t('settings.zen.descDesktop')}</p>
        </div>
        <button type="button" role="switch" aria-label={t('settings.zen.enableAria')}
          aria-checked={settings.enabled}
          className={`zen-mode-switch transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${settings.enabled ? 'bg-primary' : 'bg-muted'}`}
          onClick={() => {
            setExpanded(false);
            void setZenMode({ enabled: !settings.enabled });
          }}>
          <span aria-hidden="true" />
        </button>
      </div>
      {settings.enabled && <details open={expanded} className="zen-config-disclosure group">
        <summary
          onClick={(event) => {
            event.preventDefault();
            setExpanded((open) => !open);
          }}
          className="zen-config-summary">
          <SlidersHorizontal size={16} />
          <span>{t('settings.zen.configSummary')}</span>
          <ChevronDown size={16} className={expanded ? 'rotate-180' : ''} />
        </summary>
        {expanded && <div className="px-2 pb-2">
          <ZenModeAppearance settings={settings} onChange={(updates) => void setZenMode(updates)} />
        </div>}
      </details>}
    </Surface>
  );
}
