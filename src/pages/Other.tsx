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
import { useTaskStore } from '../store/taskStore';
import { useUsageStore } from '../store/usageStore';
import type { Theme } from '../types';
import { APP_VERSION } from '../data/release';

const BROWSER_DATA_DIR = '浏览器本地存储';

const SETTINGS_INDEX_ITEMS = [
  { id: 'general', label: '通用', icon: SlidersHorizontal, iconClass: 'text-blue-500' },
  { id: 'appearance', label: '外观', icon: Palette, iconClass: 'text-violet-500' },
  { id: 'zen', label: 'Zen', icon: ZenIcon, iconClass: 'text-purple-500' },
  { id: 'data', label: '数据', icon: Database, iconClass: 'text-cyan-600 dark:text-cyan-400' },
  { id: 'about', label: '关于', icon: Info, iconClass: 'text-amber-600 dark:text-amber-400' },
] as const;

export default function Other() {
  const {
    settings,
    updateSettings,
    setLiquidGlass,
    setFontConfig,
    toggleCapsuleMode,
    toggleAutoStart,
  } = useSettingsStore();
  const loadTasks = useTaskStore(state => state.loadTasks);
  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [dataDir, setDataDir] = useState('');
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
        setDataDir(BROWSER_DATA_DIR);
        return;
      }

      const response = await api.dataDir.getDataDir();
      if (response.success && response.data) {
        setDataDir(response.data);
      } else {
        console.error('[DataDir] 获取数据目录失败:', response.error);
        setDataDir('数据目录读取失败');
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
        toast.error(response.error || '清除数据失败');
        return;
      }

      useUsageStore.getState().clearAllData();
      await loadTasks();
      await useSettingsStore.getState().loadSettings();
    } catch (error) {
      console.error('Clear cache error:', error);
      toast.error('清除数据失败');
    }
  };

  const handleOpenDataFolder = async () => {
    if (!dataDir || dataDir === BROWSER_DATA_DIR) {
      toast.error('仅桌面端支持打开数据目录');
      return;
    }

    const response = await api.attachment.openFolderInExplorer(dataDir);
    if (!response.success) toast.error(response.error || '打开文件夹失败');
  };

  const handlePickDataDir = async () => {
    if (!isTauri()) {
      toast.error('仅桌面端支持选择目录');
      return;
    }

    try {
      const selectedPath = await open({ directory: true, multiple: false, title: '选择数据目录根路径' });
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
      console.error('[DataDir] 选择目录失败:', error);
      toast.error(`选择目录失败: ${String(error)}`);
    }
  };

  const handleChangeDataDir = async () => {
    const targetPath = newDataDir.trim().replace(/\\/g, '/');
    if (!targetPath) {
      toast.error('请选择有效路径');
      return;
    }
    if (targetPath === dataDir) {
      toast.error('新路径与当前路径相同');
      return;
    }

    setIsMigrating(true);
    try {
      const response = await api.dataDir.migrateDataDir(targetPath);
      if (!response.success) {
        toast.error(response.error || '更改数据目录失败');
        return;
      }

      setDataDir(targetPath);
      setShowDataDirDialog(false);
      setNewDataDir('');
      await updateSettings({ dataDir: targetPath });
    } catch (error) {
      console.error('[DataDir] 更改数据目录异常:', error);
      toast.error(`更改数据目录失败: ${String(error)}`);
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
        <nav className="settings-index" aria-label="设置分组">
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
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-sections">
          <div id="settings-general">
            <GeneralSettingsSection
              settings={settings}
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
          <div id="settings-zen">
            <ZenModeSettingsSection />
          </div>
          <div id="settings-data">
            <DataSettingsSection
              dataDir={dataDir}
              usageTrackingEnabled={settings.usageTrackingEnabled !== false}
              onUsageTrackingChange={(usageTrackingEnabled) =>
                void updateSettings({ usageTrackingEnabled })
              }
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
        currentDataDir={dataDir}
        newDataDir={newDataDir}
        isMigrating={isMigrating}
        onPickDirectory={() => void handlePickDataDir()}
        onConfirm={() => void handleChangeDataDir()}
        onCancel={closeDataDirectoryDialog}
      />
    </div>
  );
}
