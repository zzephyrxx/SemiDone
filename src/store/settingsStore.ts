import { invoke, isTauri } from '@tauri-apps/api/core';
import { getResolvedLanguage, normalizeLanguageSetting, setActiveLanguageSetting, syncDocumentLanguage, t, tAppError } from '../i18n/runtime';
import {
  canAnimateWindow,
  enterWindowMode,
  finishWindowTransition,
  leaveWindowMode,
  prepareWindowCollapse,
  prepareWindowExpansion,
} from '../services/windowModeTransition';
import { isAppStore } from '../platform/distribution';
import { FULL_WINDOW_SIZE, FULL_WINDOW_MINIMUM } from '../platform/runtime';
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { FontConfig, LiquidGlassSettings, ResolvedLanguage, ZenModeSettings, Settings, Theme } from '../types';
import { api, isDesktopRuntime } from '../api/tauri';
import { toast } from 'sonner';
import { DEFAULT_LIQUID_GLASS_SETTINGS, normalizeGlassPresetSettings } from '../utils/liquidGlassSettings';
import { DEFAULT_ZEN_MODE_SETTINGS, normalizeZenModeSettings } from '../utils/zenModeSettings';
import { setZenWindowMode } from '../services/zenWindowService';
import { normalizeAccentColor } from '../utils/accentColor';
import { normalizeFontScale } from '../utils/interfaceSettings';
import { cloneDefaultFontConfig, normalizeFontConfig } from '../utils/fontConfig';

interface SettingsState {
  // 状态
  settings: Settings;
  loading: boolean;
  settingsLoaded: boolean;

  // 操作
  loadSettings: () => Promise<void>;
  updateSettings: (updates: Partial<Settings>) => Promise<void>;
  setTheme: (theme: Theme) => Promise<void>;
  toggleAutoSave: () => Promise<void>;
  toggleIsPinned: () => Promise<void>;
  toggleIsCollapsed: () => Promise<void>;
  toggleCapsuleMode: () => Promise<void>;  // 切换胶囊模式开关
  setEdgeSnap: (snapped: boolean, position?: 'left' | 'right') => Promise<void>;
  resetSettings: () => Promise<void>;
  toggleAutoStart: () => Promise<void>;
  setLiquidGlass: (updates: Partial<LiquidGlassSettings>) => Promise<void>;
  setZenMode: (updates: Partial<ZenModeSettings>) => Promise<void>;
  setFontConfig: (config: FontConfig) => Promise<void>;
  resetFontConfig: () => Promise<void>;
}

const defaultSettings: Settings = {
  theme: 'light',
  accentColor: undefined,
  fontScale: 100,
  fontConfig: cloneDefaultFontConfig(),
  language: 'system',
  animationsEnabled: true,
  floatingBallAnimationEnabled: true,
  windowShadowEnabled: isAppStore,
  liquidGlass: { ...DEFAULT_LIQUID_GLASS_SETTINGS },
  zenMode: { ...DEFAULT_ZEN_MODE_SETTINGS },
  notifications: true,
  autoSave: true,
  isPinned: false,
  isCollapsed: false,
  collapseMode: 'expanded',
  useCapsuleMode: false,
  isEdgeSnapped: false,
  edgePosition: 'right',
  autoStart: false,
  closeToTray: true,
  usageTrackingEnabled: true,
};

let settingsPersistenceQueue: Promise<void> = Promise.resolve();
let zenModeTransitionQueue: Promise<void> = Promise.resolve();
let autoStartUpdating = false;
let collapseTransitionPending = false;

function queueSettingsWrite<T>(write: () => Promise<T>): Promise<T> {
  const pending = settingsPersistenceQueue.then(write);
  settingsPersistenceQueue = pending.then(() => undefined, () => undefined);
  return pending;
}


const EXPANDED_WINDOW_SIZE_CONSTRAINTS = {
  minWidth: FULL_WINDOW_MINIMUM.width,
  minHeight: FULL_WINDOW_MINIMUM.height,
};
const BAR_WINDOW_HEIGHT = 65 * 0.9;

const fixedWindowSizeConstraints = (width: number, height: number) => ({
  minWidth: width,
  minHeight: height,
  maxWidth: width,
  maxHeight: height,
});

async function setNativeWindowTopmost(enabled: boolean): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('set_window_topmost', { enabled });
}

async function updateZenMode(updates: Partial<ZenModeSettings>): Promise<void> {
  const requested = normalizeZenModeSettings({
    ...normalizeZenModeSettings(useSettingsStore.getState().settings.zenMode), ...updates,
  });
  if (requested.active !== normalizeZenModeSettings(useSettingsStore.getState().settings.zenMode).active) {
    try {
      await setZenWindowMode(requested.active);
    } catch (error) {
      console.error('Switch Zen window geometry failed:', error);
      toast.error(t('settingsStore.switchZenGeometryFailed'));
      return;
    }
  }
  const previous = useSettingsStore.getState().settings.zenMode;
  const zenMode = normalizeZenModeSettings({
    ...normalizeZenModeSettings(previous),
    ...updates,
  });
  useSettingsStore.setState((state) => ({ settings: { ...state.settings, zenMode } }));

  const rollbackIfCurrent = async () => {
    if (useSettingsStore.getState().settings.zenMode !== zenMode) return;
    useSettingsStore.setState((state) => ({ settings: { ...state.settings, zenMode: previous } }));
    if (zenMode.active !== normalizeZenModeSettings(previous).active) {
      try { await setZenWindowMode(normalizeZenModeSettings(previous).active); }
      catch (error) { console.error('Rollback Zen window geometry failed:', error); }
    }
  };
  // Serialize live color/slider updates so an older write cannot win on disk.
  const persistenceTask = queueSettingsWrite(() =>
    api.settings.updateSettings(useSettingsStore.getState().settings),
  );
  try {
    const response = await persistenceTask;
    if (!response.success) {
      await rollbackIfCurrent();
      toast.error(tAppError(response.error, 'settingsStore.saveZenFailed'));
    }
  } catch (error) {
    await rollbackIfCurrent();
    console.error('Update Zen mode settings error:', error);
    toast.error(t('settingsStore.saveZenFailed'));
  }
}

export const useSettingsStore = create<SettingsState>()(devtools(
  (set, get) => ({
      // 初始状态
      settings: defaultSettings,
      loading: false,
      settingsLoaded: false,
      
      // 操作
      loadSettings: async () => {
        set({ loading: true });
        try {
          const response = await api.settings.getSettings();
          if (response.success) {
            const stored: Partial<Settings> = response.data ?? {};
            const { minimalMode: legacyZenMode, ...storedSettings } = stored;
            const loadedSettings: Settings = {
              ...defaultSettings,
              ...storedSettings,
              ...(isAppStore ? { dataDir: undefined } : {}),
              theme: storedSettings.theme === 'dark' ? 'dark' : 'light',
              accentColor: normalizeAccentColor(storedSettings.accentColor),
              liquidGlass: normalizeGlassPresetSettings(response.data?.liquidGlass),
              zenMode: normalizeZenModeSettings(storedSettings.zenMode ?? legacyZenMode),
              closeToTray: storedSettings.closeToTray !== false,
              usageTrackingEnabled: storedSettings.usageTrackingEnabled !== false,
              fontScale: normalizeFontScale(storedSettings.fontScale),
              fontConfig: normalizeFontConfig(storedSettings.fontConfig),
              language: normalizeLanguageSetting(storedSettings.language),
              animationsEnabled: storedSettings.animationsEnabled !== false,
              floatingBallAnimationEnabled: storedSettings.floatingBallAnimationEnabled !== false,
              windowShadowEnabled: storedSettings.windowShadowEnabled ?? isAppStore,
            };
            if (isDesktopRuntime) {
              try {
                const autostart = await api.autostart.getAutostartEnabled();
                if (autostart.success && typeof autostart.data === 'boolean') {
                  loadedSettings.autoStart = autostart.data;
                }
              } catch (error) {
                console.warn('Failed to read system autostart state:', error);
              }
            }
            set({ settings: loadedSettings });
            
            // 应用主题
            if (loadedSettings.theme) {
              document.documentElement.setAttribute('data-theme', loadedSettings.theme);
            }
            
            // 恢复置顶状态
            if (loadedSettings.isPinned) {
              try {
                await setNativeWindowTopmost(true);
                console.log('Window pinned state restored');
              } catch (error) {
                console.warn('Failed to restore pin state:', error);
              }
            }

            // 初始化窗口尺寸和折叠模式
            try {
              // 确保collapseMode字段存在，如果不存在则根据isCollapsed设置默认值
              let finalSettings = { ...loadedSettings };
              if (!finalSettings.collapseMode) {
                finalSettings.collapseMode = finalSettings.isCollapsed ? 'bar' : 'expanded';
              }
              
              // 每次启动都重置为展开状态（仅本地，不写回后端，避免覆盖其他设置）
              if (finalSettings.isCollapsed || finalSettings.collapseMode !== 'expanded') {
                // 重置为展开状态
                finalSettings = { 
                  ...finalSettings, 
                  isCollapsed: false, 
                  collapseMode: 'expanded',
                  isEdgeSnapped: false 
                };
                set({ settings: finalSettings });
              }
              
              // 保存默认尺寸（如果还没有保存）
              if (!localStorage.getItem('expandedWindowSize')) {
                const defaultSize = { ...FULL_WINDOW_SIZE };
                localStorage.setItem('expandedWindowSize', JSON.stringify(defaultSize));
                console.log('📏 Saved initial window size (default):', defaultSize.width, 'x', defaultSize.height);
              }
            } catch (error) {
              console.warn('Failed to initialize window state:', error);
            }
            try {
              await setZenWindowMode(loadedSettings.zenMode.active, true);
            } catch (error) {
              console.error('Restore Zen window geometry failed:', error);
              set((state) => ({ settings: {
                ...state.settings, zenMode: { ...loadedSettings.zenMode, active: false },
              } }));
              toast.error(t('settingsStore.restoreZenGeometryFailed'));
            }
          } else {
            console.warn('Load settings failed:', response.error);
            set({ settings: defaultSettings });
          }
        } catch (error) {
          console.error('Load settings error:', error);
          set({ settings: defaultSettings });
        } finally {
          // Synchronize both states, including reloads after imports or fallback defaults.
          try { await setNativeWindowTopmost(get().settings.isPinned); }
          catch (error) { console.warn('Failed to restore native pin state:', error); }
          set({ loading: false, settingsLoaded: true });
        }
      },
      
      updateSettings: async (updates: Partial<Settings>) => {
        await queueSettingsWrite(async () => {
          const currentSettings = get().settings;
          const normalizedUpdates = {
            ...updates,
            ...('language' in updates ? { language: normalizeLanguageSetting(updates.language) } : {}),
            ...('accentColor' in updates ? { accentColor: normalizeAccentColor(updates.accentColor) } : {}),
            ...(updates.fontScale !== undefined ? { fontScale: normalizeFontScale(updates.fontScale) } : {}),
            ...('fontConfig' in updates ? { fontConfig: normalizeFontConfig(updates.fontConfig) } : {}),
            ...(updates.liquidGlass ? { liquidGlass: normalizeGlassPresetSettings(updates.liquidGlass) } : {}),
            ...(updates.zenMode ? { zenMode: normalizeZenModeSettings(updates.zenMode) } : {}),
          };

          let nativePinChanged = false;
          const rollbackPin = async () => {
            if (!nativePinChanged) return;
            nativePinChanged = false;
            try { await setNativeWindowTopmost(currentSettings.isPinned); }
            catch (error) { console.warn('Failed to restore native pin state:', error); }
          };
          try {
            if (updates.isPinned !== undefined && updates.isPinned !== currentSettings.isPinned) {
              await setNativeWindowTopmost(updates.isPinned);
              nativePinChanged = true;
            }
            const response = await api.settings.updateSettings({ ...currentSettings, ...normalizedUpdates });
            if (response.success) {
              // Preserve live appearance changes queued while this write was in flight.
              set((state) => ({ settings: { ...state.settings, ...normalizedUpdates } }));
            } else {
              await rollbackPin();
              toast.error(tAppError(response.error, 'settingsStore.saveFailed'));
            }
          } catch (error) {
            await rollbackPin();
            console.error('Update settings error:', error);
            toast.error(t('settingsStore.saveFailed'));
          }
        });
      },
      
      setTheme: async (theme: Theme) => {
        await get().updateSettings({ theme });
      },

      setLiquidGlass: async (updates: Partial<LiquidGlassSettings>) => {
        const previousSettings = get().settings;
        const liquidGlass = normalizeGlassPresetSettings({
          ...previousSettings.liquidGlass,
          ...updates,
        });
        const nextSettings = { ...previousSettings, liquidGlass };
        set({ settings: nextSettings });

        const rollbackIfCurrent = () => {
          const currentSettings = get().settings;
          if (currentSettings.liquidGlass !== liquidGlass) return;
          set({
            settings: {
              ...currentSettings,
              liquidGlass: previousSettings.liquidGlass,
            },
          });
        };

        const persistenceTask = queueSettingsWrite(() =>
          api.settings.updateSettings(get().settings),
        );

        try {
          const response = await persistenceTask;
          if (!response.success) {
            rollbackIfCurrent();
            toast.error(tAppError(response.error, 'settingsStore.saveLiquidGlassFailed'));
          }
        } catch (error) {
          rollbackIfCurrent();
          console.error('Update liquid glass settings error:', error);
          toast.error(t('settingsStore.saveLiquidGlassFailed'));
        }
      },

      setZenMode: (updates: Partial<ZenModeSettings>) => {
        if (updates.active === undefined && updates.enabled === undefined) return updateZenMode(updates);
        // Serialize mode switches as well as native resize operations, including rapid disable/exit.
        const transition = zenModeTransitionQueue.then(() => updateZenMode(updates));
        zenModeTransitionQueue = transition.catch(() => undefined);
        return transition;
      },

      setFontConfig: async (config: FontConfig) => {
        const previousSettings = get().settings;
        const fontConfig = normalizeFontConfig(config);
        const nextSettings = { ...previousSettings, fontConfig };
        set({ settings: nextSettings });

        const rollbackIfCurrent = () => {
          const currentSettings = get().settings;
          if (currentSettings.fontConfig !== fontConfig) return;
          set({
            settings: {
              ...currentSettings,
              fontConfig: previousSettings.fontConfig,
            },
          });
        };

        const persistenceTask = queueSettingsWrite(() =>
          api.settings.updateSettings(get().settings),
        );

        try {
          const response = await persistenceTask;
          if (!response.success) {
            rollbackIfCurrent();
            toast.error(tAppError(response.error, 'settingsStore.saveFontFailed'));
          }
        } catch (error) {
          rollbackIfCurrent();
          console.error('Update font config error:', error);
          toast.error(t('settingsStore.saveFontFailed'));
        }
      },

      resetFontConfig: async () => {
        await get().setFontConfig(cloneDefaultFontConfig());
      },
      toggleAutoSave: async () => {
        const currentSettings = get().settings;
        await get().updateSettings({ autoSave: !currentSettings.autoSave });
      },
      
      toggleIsPinned: async () => {
        const currentSettings = get().settings;
        const newPinnedState = !currentSettings.isPinned;
        try {
          // 由 Rust 原生层同步置顶状态并启动/停止 Windows 守卫。
          await setNativeWindowTopmost(newPinnedState);
          
          // 先更新本地状态，再保存到后端
          set((state) => ({ settings: { ...state.settings, isPinned: newPinnedState } }));
          // 应用主题变化（如果需要）
          document.documentElement.setAttribute('data-theme', currentSettings.theme);

          // 异步保存到后端，不阻塞UI
          try {
            await queueSettingsWrite(() => api.settings.updateSettings(get().settings));
          } catch (saveError) {
            console.warn('Failed to save pin state to backend:', saveError);
          }
        } catch (error) {
          console.error('Failed to toggle pinned state:', error);
          toast.error(t('settingsStore.togglePinFailed'));
        }
      },
      
      toggleIsCollapsed: async () => {
        if (collapseTransitionPending) return;
        collapseTransitionPending = true;
        const currentSettings = get().settings;
        const newCollapsedState = !currentSettings.isCollapsed;
        
        try {
          const { getCurrentWindow, LogicalSize } = await import('@tauri-apps/api/window');
          const appWindow = getCurrentWindow();
          
          const animated = canAnimateWindow(currentSettings.animationsEnabled !== false);
          const resize = (width: number, height: number) => appWindow.setSize(new LogicalSize(width, height));
          const newCollapseMode: import('../types').CollapseMode = newCollapsedState
            ? (currentSettings.useCapsuleMode ? 'floating' : 'bar')
            : 'expanded';

          if (newCollapsedState) {
            // 折叠前先保存当前窗口尺寸（如果是展开状态）
            if (currentSettings.collapseMode === 'expanded') {
              try {
                const physicalSize = await appWindow.innerSize();
                const scaleFactor = await appWindow.scaleFactor();
                const logicalSize = physicalSize.toLogical(scaleFactor);
                const currentSize = { 
                  width: Math.round(logicalSize.width), 
                  height: Math.round(logicalSize.height) 
                };
                localStorage.setItem('expandedWindowSize', JSON.stringify(currentSize));
                console.log('💾 Saved window size before collapsing:', currentSize);
              } catch (error) {
                console.error('Failed to save the current window size:', error);
              }
            }

            if (animated) {
              await leaveWindowMode(true, newCollapseMode);
            } else if (isAppStore) {
              await prepareWindowCollapse(newCollapseMode);
            }

            let collapsedWidth: number;
            let collapsedHeight: number;

            if (currentSettings.useCapsuleMode) {
              // 圆球模式：60x60正方形尺寸
              console.log('🔵 Switched to floating ball mode: 60x60');
              collapsedWidth = 60;
              collapsedHeight = 60;
            } else {
              // 条状模式：原有逻辑
              const savedSize = localStorage.getItem('expandedWindowSize');
              let targetWidth = 550;
              if (savedSize) {
                const { width } = JSON.parse(savedSize);
                targetWidth = width;
              }
              console.log('📏 Switched to compact bar mode:', targetWidth, 'x', BAR_WINDOW_HEIGHT);
              collapsedWidth = targetWidth;
              collapsedHeight = BAR_WINDOW_HEIGHT;
            }

            // 不再切换 resizable。Tao 在 Windows 上切到 false 会移除
            // WS_THICKFRAME 并重建原生 frame，导致任务栏恢复动画先闪到左上角。
            // 保持创建时的原生样式，仅用相同的 min/max 约束锁定折叠尺寸。
            await appWindow.setSizeConstraints(null);
            await resize(collapsedWidth, collapsedHeight);
            await appWindow.setSizeConstraints(
              fixedWindowSizeConstraints(collapsedWidth, collapsedHeight),
            );
          } else {
            // 展开模式：先收束并进入原生隐藏遮罩态，再调整窗口到主窗口尺寸，最后挂载完整主界面
            if (animated || isAppStore) {
              await prepareWindowExpansion(currentSettings.collapseMode, animated);
            }

            // 折叠态的 min/max 相同，必须先完整解除再放大窗口。
            await appWindow.setSizeConstraints(null);

            const savedSize = localStorage.getItem('expandedWindowSize');
            if (savedSize) {
              const { width, height } = JSON.parse(savedSize);
              console.log('🔼 Restored saved window size:', width, 'x', height);
              await resize(width, height);
            } else {
              console.log('🔼 Using default window size:', FULL_WINDOW_SIZE);
              await resize(FULL_WINDOW_SIZE.width, FULL_WINDOW_SIZE.height);
            }

            // 重新启用展开态最小尺寸；省略 max 会同时保持最大尺寸为空。
            await appWindow.setSizeConstraints(EXPANDED_WINDOW_SIZE_CONSTRAINTS);
          }
          
          // 窗口尺寸与约束调整完毕后再切换 DOM：避免在 60x60 小视口内强排首页，也不再阻塞等待 WebGL
          set((state) => ({ settings: {
            ...state.settings,
            isCollapsed: newCollapsedState,
            collapseMode: newCollapseMode,
            isEdgeSnapped: false,
          } }));
          if (animated || isAppStore) {
            await enterWindowMode(
              newCollapsedState ? 'expanded' : currentSettings.collapseMode,
              animated,
            );
          }
          
          // 异步保存到后端
          try {
            await queueSettingsWrite(() => api.settings.updateSettings(get().settings));
          } catch (saveError) {
            console.warn('Failed to save collapse state to backend:', saveError);
          }
        } catch (error) {
          console.error('Failed to toggle collapsed state:', error);
          toast.error(t('settingsStore.toggleCollapseFailed'));
        } finally {
          try { await finishWindowTransition(); }
          catch (error) { console.warn('Failed to restore window after transition:', error); }
          collapseTransitionPending = false;
        }
      },
      
      toggleCapsuleMode: async () => {
        const currentSettings = get().settings;
        const newCapsuleMode = !currentSettings.useCapsuleMode;
        
        try {
          set((state) => ({ settings: { ...state.settings, useCapsuleMode: newCapsuleMode } }));
          
          // 异步保存到后端
          try {
            await queueSettingsWrite(() => api.settings.updateSettings(get().settings));
          } catch (saveError) {
            console.warn('Failed to save capsule mode to backend:', saveError);
          }
        } catch (error) {
          console.error('Failed to toggle capsule mode:', error);
          toast.error(t('settingsStore.toggleCapsuleFailed'));
        }
      },
      
      setEdgeSnap: async (snapped: boolean, position?: 'left' | 'right') => {
        const currentSettings = get().settings;
        const edgeSettings = {
          isEdgeSnapped: snapped,
          edgePosition: position || currentSettings.edgePosition || 'right'
        };
        
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          const appWindow = getCurrentWindow();
          
          if (snapped && position) {
            // 使用当前显示器的真实物理坐标，兼容副屏、负坐标和 DPI 缩放。
            const {
              currentMonitor,
              LogicalSize,
              PhysicalPosition,
            } = await import('@tauri-apps/api/window');
            const monitor = await currentMonitor();
            if (!monitor) throw new Error(t('settingsStore.edgeSnapNoMonitor'));

            const logicalSize = 30;
            const physicalSize = Math.round(logicalSize * monitor.scaleFactor);
            const monitorLeft = monitor.position.x;
            const monitorRight = monitorLeft + monitor.size.width;
            const x = position === 'left'
              ? monitorLeft
              : monitorRight - physicalSize;
            const y = monitor.position.y + Math.floor((monitor.size.height - physicalSize) / 2);

            await appWindow.setSizeConstraints(null);
            await appWindow.setSize(new LogicalSize(logicalSize, logicalSize));
            await appWindow.setSizeConstraints(
              fixedWindowSizeConstraints(logicalSize, logicalSize),
            );
            await appWindow.setPosition(new PhysicalPosition(x, y));
          } else if (!snapped && currentSettings.collapseMode === 'floating') {
            // 取消吸附：恢复为完整圆球形状
            const { LogicalSize } = await import('@tauri-apps/api/window');
            await appWindow.setSizeConstraints(null);
            await appWindow.setSize(new LogicalSize(60, 60));
            await appWindow.setSizeConstraints(fixedWindowSizeConstraints(60, 60));
          }
          
          set((state) => ({ settings: { ...state.settings, ...edgeSettings } }));
          
          // 异步保存到后端
          try {
            await queueSettingsWrite(() => api.settings.updateSettings(get().settings));
          } catch (saveError) {
            console.warn('Failed to save edge snap state to backend:', saveError);
          }
        } catch (error) {
          console.error('Failed to set edge snap:', error);
        }
      },
      
      resetSettings: async () => {
        await get().updateSettings(defaultSettings);
      },

      toggleAutoStart: async () => {
        if (autoStartUpdating) return;
        autoStartUpdating = true;
        try {
          const response = await api.autostart.setAutostartEnabled(!get().settings.autoStart);
          if (!response.success || typeof response.data !== 'boolean') {
            toast.error(tAppError(response.error, 'settingsStore.autoStartFailed'));
            return;
          }
          // The OS is authoritative; a rejected operation must not flip the switch.
          const newSettings = { ...get().settings, autoStart: response.data };
          set({ settings: newSettings });
          try {
            const saved = await queueSettingsWrite(() => api.settings.updateSettings(get().settings));
            if (!saved.success) toast.error(t('settingsStore.autoStartSaveFailed'));
          } catch (error) {
            console.error('Save autostart preference failed:', error);
            toast.error(t('settingsStore.autoStartSaveFailed'));
          }
        } catch (error) {
          console.error('[Autostart] Failed to toggle autostart:', error);
          toast.error(t('settingsStore.autoStartFailed'));
        } finally {
          autoStartUpdating = false;
        }
      },
    }),
  {
    name: 'settings-store',
  }
));

// 初始化主题
export const initializeTheme = () => {
  const settings = useSettingsStore.getState().settings;
  document.documentElement.setAttribute('data-theme', settings.theme);
};

let nativeLanguageSync = Promise.resolve();
let appliedNativeLanguage: ResolvedLanguage | undefined;

function syncLanguageSetting(setting: Settings['language']) {
  setActiveLanguageSetting(setting);
  const language = getResolvedLanguage();
  syncDocumentLanguage(language);
  if (!isTauri() || !useSettingsStore.getState().settingsLoaded) return;

  nativeLanguageSync = nativeLanguageSync.then(async () => {
    if (language !== getResolvedLanguage() || language === appliedNativeLanguage) return;
    await invoke('set_app_language', { language });
    appliedNativeLanguage = language;
  }).catch(error => console.warn('Failed to update native app language:', error));
}

syncLanguageSetting(useSettingsStore.getState().settings.language);
useSettingsStore.subscribe((state, previous) => {
  if (state.settings.language !== previous.settings.language || (state.settingsLoaded && !previous.settingsLoaded)) {
    syncLanguageSetting(state.settings.language);
  }
  if (typeof document !== 'undefined' && state.settings.theme !== previous.settings.theme) {
    document.documentElement.dataset.theme = state.settings.theme;
  }
});

if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => syncLanguageSetting(useSettingsStore.getState().settings.language));
}
