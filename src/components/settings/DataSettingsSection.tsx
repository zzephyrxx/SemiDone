import { useI18n } from '../../i18n';
import { isAppStore } from '../../platform/distribution';
import { GlassButton } from '../../ui/GlassButton';
import { Surface } from '../../ui/Surface';
import {
  ChartNoAxesCombined,
  Cloud,
  Database,
  ExternalLink,
  FileDown,
  Folder,
  FolderLock,
} from '../../ui/icons';
import type { ReactNode } from 'react';
import { SettingSwitch } from './SettingPrimitives';

interface DataSettingsSectionProps {
  dataDir: string;
  usageTrackingEnabled?: boolean;
  onUsageTrackingChange?: (enabled: boolean) => void;
  syncEnabled?: boolean;
  syncBusy?: boolean;
  onSyncEnabledChange?: (enabled: boolean) => void;
  onOpenSyncConfig?: () => void;
  onOpenDirectory: () => void;
  onChangeDirectory: () => void;
  onExport: () => void;
  onClear: () => void;
}

interface DataRowProps {
  icon: ReactNode;
  iconClass: string;
  title: ReactNode;
  badge?: ReactNode;
  description?: ReactNode;
  actions: ReactNode;
}

function DataRow({ icon, iconClass, title, badge, description, actions }: DataRowProps) {
  return (
    <div className="settings-data-row min-h-[54px] items-center px-3 py-2">
      <div className={`settings-row-icon flex h-5 w-5 shrink-0 items-center justify-center ${iconClass}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          {badge}
        </div>
        {description ? (
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{description}</div>
        ) : null}
      </div>
      <div className="settings-data-actions flex items-center gap-2">{actions}</div>
    </div>
  );
}

const baseButtonClass = 'inline-flex items-center justify-center gap-1 font-medium';

export default function DataSettingsSection({
  dataDir,
  usageTrackingEnabled = true,
  onUsageTrackingChange,
  syncEnabled = false,
  syncBusy = false,
  onSyncEnabledChange,
  onOpenSyncConfig,
  onOpenDirectory,
  onChangeDirectory,
  onExport,
  onClear,
}: DataSettingsSectionProps) {
  const { t } = useI18n();
  return (
    <Surface
      as="section"
      htmlRole="region"
      aria-labelledby="data-settings-title"
      className="card card-shadow slide-up rounded-2xl p-3"
    >
      <div className="mb-3 flex items-center gap-2 px-1">
        <Database className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
        <h2 id="data-settings-title" className="text-base font-semibold text-foreground">
          {t('settings.data.title')}
        </h2>
      </div>

      <div className="divide-y divide-border/40">
        <DataRow
          icon={<ChartNoAxesCombined className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
          iconClass="bg-emerald-500/10"
          title={t('settings.data.usageTitle')}
          actions={(
            <SettingSwitch
              label={t('settings.data.usageAria')}
              checked={usageTrackingEnabled}
              onChange={() => onUsageTrackingChange?.(!usageTrackingEnabled)}
              accentClass="bg-primary"
            />
          )}
        />

        <DataRow
          icon={<Cloud className="h-5 w-5 text-sky-600 dark:text-sky-400" />}
          iconClass="bg-sky-500/10"
          title={t('settings.data.syncTitle')}
          actions={(
            <>
              {syncEnabled && (
                <GlassButton
                  type="button"
                  onClick={() => onOpenSyncConfig?.()}
                  className={`${baseButtonClass} text-primary hover:text-primary/80`}
                >
                  {t('sync.configure')}
                </GlassButton>
              )}
              <SettingSwitch
                label={t('settings.data.syncAria')}
                checked={syncEnabled}
                disabled={syncBusy}
                onChange={() => onSyncEnabledChange?.(!syncEnabled)}
                accentClass="bg-primary"
              />
            </>
          )}
        />

        <DataRow
          icon={<FileDown className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
          iconClass="bg-blue-500/10"
          title={t('settings.data.exportTitle')}
          actions={(
            <GlassButton
              type="button"
              onClick={onExport}
              className={`${baseButtonClass} text-primary hover:text-primary/80`}
            >
              {t('common.export')}
            </GlassButton>
          )}
        />

        <DataRow
          icon={<Folder className="h-5 w-5 text-orange-600 dark:text-orange-400" />}
          iconClass="bg-orange-500/10"
          title={t('settings.data.dirTitle')}
          actions={(
            <>
              <GlassButton
                type="button"
                onClick={onOpenDirectory}
                className={`${baseButtonClass} text-primary hover:text-primary/80`}
                aria-label={t('settings.data.openDirAria')}
                title={dataDir ? `${t('settings.data.openDirTooltip')} (${dataDir})` : t('settings.data.openDirTooltip')}
              >
                <ExternalLink className="h-4 w-4" />
              </GlassButton>
              {!isAppStore && (
                <GlassButton
                  type="button"
                  onClick={onChangeDirectory}
                  className={`${baseButtonClass} text-primary hover:text-primary/80`}
                  title={t('settings.data.changeDirTooltip')}
                >
                  {t('common.change')}
                </GlassButton>
              )}
            </>
          )}
        />

        <DataRow
          icon={<FolderLock className="h-5 w-5 text-red-600 dark:text-red-400" />}
          iconClass="bg-red-500/10"
          title={t('settings.data.manageTitle')}
          actions={(
            <GlassButton
              type="button"
              onClick={onClear}
              className={`${baseButtonClass} text-destructive hover:text-destructive/80`}
            >
              {t('settings.data.clearBtn')}
            </GlassButton>
          )}
        />
      </div>
    </Surface>
  );
}
