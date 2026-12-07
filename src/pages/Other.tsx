import { tAppError } from '../i18n/runtime';
import { useI18n } from '../i18n';
import { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { SlidersHorizontal, Palette, Database, Info } from '../ui/icons';
import ZenIcon from '../components/icons/ZenIcon';
import { toast } from 'sonner';
import ClearCacheDialog from '../components/ClearCacheDialog';
import ReportExportDialog from '../components/ReportExportDialog';
import AboutSettingsSection from '../components/settings/AboutSettingsSection';
import GeneralSettingsSection from '../components/settings/GeneralSettingsSection';
import AppearanceSettingsSection from '../components/settings/AppearanceSettingsSection';
import ZenModeSettingsSection from '../components/settings/ZenModeSettingsSection';
import DataDirectoryDialog from '../components/settings/DataDirectoryDialog';
import DataSettingsSection from '../components/settings/DataSettingsSection';
import { api } from '../api/tauri';
import { useSettingsStore } from '../store/settingsStore';
import { useSyncStore } from '../store/syncStore';
import { useTaskStore } from '../store/taskStore';
import { useUsageStore } from '../store/usageStore';
import type { Theme } from '../types';
import { APP_VERSION } from '../data/release';

const SETTINGS_INDEX_ITEMS = [
  { id: 'appearance', label: 'settings.index.appearance', icon: Palette, iconClass: 'text-violet-500' },
  { id: 'general', label: 'settings.index.general', icon: SlidersHorizontal, iconClass: 'text-blue-500' },
  { id: 'zen', label: 'settings.index.zen', icon: ZenIcon, iconClass: 'text-purple-500' },
  { id: 'data', label: 'settings.index.data', icon: Database, iconClass: 'text-cyan-600 dark:text-cyan-400' },
  { id: 'about', label: 'settings.index.about', icon: Info, iconClass: 'text-amber-600 dark:text-amber-400' },
] as const;

export default function Other() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    setLiquidGlass,
    setFontConfig,
    toggleCapsuleMode,
    toggleAutoStart,
  } = useSettingsStore();
  const loadTasks = useTaskStore(state => state.loadTasks);
  const syncEnabled = useSyncStore(state => state.status.enabled);
  const syncBusy = useSyncStore(state => state.busy);
  const setSyncEnabled = useSyncStore(state => state.setEnabled);
  const openSyncModal = useSyncStore(state => state.openModal);
  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [dataDir, setDataDir] = useState<string | null>('');
  const displayDataDir = !isTauri() ? t('settings.browserDataDir') : dataDir ?? t('settings.dataDirReadFailed');
  const [showDataDirDialog, setShowDataDirDialog] = useState(false);
  const [newDataDir, setNewDataDir] = useState('');
  const [isMigrating, setIsMigrating] = useState(false);

  useEffect(() => {
    const loadPageData = async () => {
      try {
        if (isTauri()) setAppVersion(await getVersion());
      } catch (error) {
        console.error('Failed to get app version:', error);
        setAppVersion(APP_VERSION);
      }

      if (!isTauri()) {
        return;
      }

      const response = await api.dataDir.getDataDir();
      if (response.success && response.data) {
        setDataDir(response.data);
      } else {
        console.error('[DataDir] Failed to get the data directory:', response.error);
        setDataDir(null);
      }
    };

    void loadPageData();
  }, []);

  const handleThemeChange = async (theme: Theme) => {
    await updateSettings({ theme });
  };

  const handleClearCache = async () => {
    try {
      const response = await api.data.clearAllData();
      if (!response.success) {
        toast.error(tAppError(response.error, 'settings.clearDataFailed'));
        return;
      }

      useUsageStore.getState().clearAllData();
      await loadTasks();
      await useSettingsStore.getState().loadSettings();
    } catch (error) {
      console.error('Clear cache error:', error);
      toast.error(t('settings.clearDataFailed'));
    }
  };

  const handleOpenDataFolder = async () => {
    if (!isTauri() || !dataDir) {
      toast.error(t('settings.openDirDesktopOnly'));
      return;
    }

    const response = await api.attachment.openFolderInExplorer(dataDir);
    if (!response.success) toast.error(tAppError(response.error, 'attachments.openFolderFailed'));
  };

  const handlePickDataDir = async () => {
    if (!isTauri()) {
      toast.error(t('settings.pickDirDesktopOnly'));
      return;
    }

    try {
      const selectedPath = await open({ directory: true, multiple: false, title: t('settings.pickDirTitle') });
      if (!selectedPath || Array.isArray(selectedPath)) return;

      const normalizedBasePath = selectedPath.replace(/\\/g, '/').replace(/\/$/, '');
      if (normalizedBasePath.endsWith('/SemiDone/SemiDoneData')) {
        setNewDataDir(normalizedBasePath);
      } else if (normalizedBasePath.endsWith('/SemiDone')) {
        setNewDataDir(`${normalizedBasePath}/SemiDoneData`);
      } else {
        setNewDataDir(`${normalizedBasePath}/SemiDone/SemiDoneData`);
      }
    } catch (error) {
      console.error('[DataDir] Failed to select a folder:', error);
      toast.error(tAppError(String(error), 'settings.pickDirFallback'));
    }
  };

  const handleChangeDataDir = async () => {
    const targetPath = newDataDir.trim().replace(/\\/g, '/');
    if (!targetPath) {
      toast.error(t('settings.selectValidPath'));
      return;
    }
    if (targetPath === dataDir) {
      toast.error(t('settings.sameDataDir'));
      return;
    }

    setIsMigrating(true);
    try {
      const response = await api.dataDir.migrateDataDir(targetPath);
      if (!response.success) {
        toast.error(tAppError(response.error, 'settings.changeDataDirFailed'));
        return;
      }

      setDataDir(targetPath);
      setShowDataDirDialog(false);
      setNewDataDir('');
      await updateSettings({ dataDir: targetPath });
    } catch (error) {
      console.error('[DataDir] Failed to change the data directory:', error);
      toast.error(tAppError(String(error), 'settings.changeDataDirFailed'));
    } finally {
      setIsMigrating(false);
    }
  };

  const openDataDirectoryDialog = () => {
    setNewDataDir('');
    setShowDataDirDialog(true);
  };

  const closeDataDirectoryDialog = () => {
    setShowDataDirDialog(false);
    setNewDataDir('');
  };

  return (
    <div className="workspace-page settings-page">
      <div className="settings-container">
        <nav className="settings-index" aria-label={t('settings.indexAriaLabel')}>
          {SETTINGS_INDEX_ITEMS.map(({ id, label, icon: Icon, iconClass }) => (
            <button
              key={id}
              type="button"
              onClick={() =>
                document
                  .getElementById(`settings-${id}`)
                  ?.scrollIntoView({ block: 'start', behavior: 'instant' })
              }
            >
              <Icon size={15} className={iconClass} />
              <span>{t(label)}</span>
            </button>
          ))}
        </nav>
        <div className="settings-sections">
          <div id="settings-appearance">
            <AppearanceSettingsSection
              settings={settings}
              onAccentColorChange={(accentColor) => void updateSettings({ accentColor })}
              onThemeChange={(theme) => void handleThemeChange(theme)}
              onFontScaleChange={(fontScale) => void updateSettings({ fontScale })}
              onFontConfigChange={(fontConfig) => void setFontConfig(fontConfig)}
              onWindowShadowChange={(windowShadowEnabled) =>
                void updateSettings({ windowShadowEnabled })
              }
              onLiquidGlassChange={(updates) => void setLiquidGlass(updates)}
            />
          </div>
          <div id="settings-general">
            <GeneralSettingsSection
              settings={settings}
              onLanguageChange={(language) => void updateSettings({ language })}
              onToggleAutoStart={() => void toggleAutoStart()}
              autoStartAvailable={isTauri() && !import.meta.env.DEV}
              onToggleCapsuleMode={() => void toggleCapsuleMode()}
              onCloseToTrayChange={(closeToTray) => void updateSettings({ closeToTray })}
              onAnimationsChange={(animationsEnabled) => void updateSettings({ animationsEnabled })}
              onFloatingBallAnimationChange={(floatingBallAnimationEnabled) =>
                void updateSettings({ floatingBallAnimationEnabled })
              }
            />
          </div>
          <div id="settings-zen">
            <ZenModeSettingsSection />
          </div>
          <div id="settings-data">
            <DataSettingsSection
              dataDir={displayDataDir}
              usageTrackingEnabled={settings.usageTrackingEnabled !== false}
              onUsageTrackingChange={(usageTrackingEnabled) =>
                void updateSettings({ usageTrackingEnabled })
              }
              syncEnabled={syncEnabled}
              syncBusy={syncBusy}
              onSyncEnabledChange={(enabled) => void setSyncEnabled(enabled)}
              onOpenSyncConfig={() => openSyncModal()}
              onOpenDirectory={() => void handleOpenDataFolder()}
              onChangeDirectory={openDataDirectoryDialog}
              onExport={() => setShowExportDialog(true)}
              onClear={() => setShowClearDialog(true)}
            />
          </div>
          <div id="settings-about">
            <AboutSettingsSection appVersion={appVersion} />
          </div>
        </div>
      </div>

      <ClearCacheDialog
        isOpen={showClearDialog}
        onClose={() => setShowClearDialog(false)}
        onConfirm={handleClearCache}
      />
      <ReportExportDialog isOpen={showExportDialog} onClose={() => setShowExportDialog(false)} />
      <DataDirectoryDialog
        isOpen={showDataDirDialog}
        currentDataDir={displayDataDir}
        newDataDir={newDataDir}
        isMigrating={isMigrating}
        onPickDirectory={() => void handlePickDataDir()}
        onConfirm={() => void handleChangeDataDir()}
        onCancel={closeDataDirectoryDialog}
      />
    </div>
  );
}
