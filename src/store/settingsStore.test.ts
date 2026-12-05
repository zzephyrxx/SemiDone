// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../types';

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  setZenWindowMode: vi.fn(),
  updateSettings: vi.fn(),
  setAutostartEnabled: vi.fn(),
  getAutostartEnabled: vi.fn(),
  invoke: vi.fn(),
  setSize: vi.fn(),
  setSizeConstraints: vi.fn(),
  setResizable: vi.fn(),
  setPosition: vi.fn(),
  innerSize: vi.fn(),
  scaleFactor: vi.fn(),
  currentMonitor: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../services/zenWindowService', () => ({ setZenWindowMode: mocks.setZenWindowMode }));

vi.mock('../api/tauri', () => ({
  isDesktopRuntime: true,
  api: {
    settings: { getSettings: mocks.getSettings, updateSettings: mocks.updateSettings },
    autostart: { setAutostartEnabled: mocks.setAutostartEnabled, getAutostartEnabled: mocks.getAutostartEnabled },
  },
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: mocks.invoke,
  isTauri: () => true,
}));

vi.mock('@tauri-apps/api/window', () => {
  class LogicalSize {
    constructor(
      public width: number,
      public height: number,
    ) {}
  }

  class PhysicalPosition {
    constructor(
      public x: number,
      public y: number,
    ) {}
  }

  return {
    getCurrentWindow: () => ({
      setSize: mocks.setSize,
      setSizeConstraints: mocks.setSizeConstraints,
      setResizable: mocks.setResizable,
      setPosition: mocks.setPosition,
      innerSize: mocks.innerSize,
      scaleFactor: mocks.scaleFactor,
    }),
    currentMonitor: mocks.currentMonitor,
    LogicalSize,
    PhysicalPosition,
  };
});

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

import { useSettingsStore } from './settingsStore';

const defaultSettings: Settings = {
  theme: 'light',
  liquidGlass: {
    enabled: true,
    blur: 6,
    refraction: 42,
    dispersion: true,
  },
  notifications: true,
  autoSave: true,
  isPinned: false,
  isCollapsed: false,
  collapseMode: 'expanded',
  useCapsuleMode: false,
  isEdgeSnapped: false,
  edgePosition: 'right',
  autoStart: false,
  usageTrackingEnabled: true,
};

describe('settings action notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateSettings.mockResolvedValue({ success: true, data: true });
    mocks.setZenWindowMode.mockResolvedValue(undefined);
    mocks.setAutostartEnabled.mockResolvedValue({ success: true, data: true });
    mocks.getAutostartEnabled.mockResolvedValue({ success: true, data: false });
    mocks.invoke.mockResolvedValue(undefined);
    mocks.setSize.mockResolvedValue(undefined);
    mocks.setSizeConstraints.mockResolvedValue(undefined);
    mocks.setResizable.mockResolvedValue(undefined);
    mocks.setPosition.mockResolvedValue(undefined);
    mocks.innerSize.mockResolvedValue({
      toLogical: () => ({ width: 550, height: 1000 }),
    });
    mocks.scaleFactor.mockResolvedValue(1);
    mocks.currentMonitor.mockResolvedValue({
      position: { x: -1920, y: 0 },
      size: { width: 1920, height: 1080 },
      scaleFactor: 1.5,
    });
    localStorage.clear();
    useSettingsStore.setState({ settings: { ...defaultSettings }, loading: false });
  });

  it('defaults legacy settings to the system language and restores explicit choices from storage', async () => {
    mocks.getSettings.mockResolvedValueOnce({ success: true, data: defaultSettings });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.language).toBe('system');

    await useSettingsStore.getState().updateSettings({ language: 'en-US' });
    const persisted = mocks.updateSettings.mock.lastCall?.[0];
    expect(persisted.language).toBe('en-US');

    mocks.getSettings.mockResolvedValueOnce({ success: true, data: persisted });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.language).toBe('en-US');

    await useSettingsStore.getState().resetSettings();
    expect(mocks.updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({ language: 'system' }));
    expect(useSettingsStore.getState().settings.language).toBe('system');
  });

  it('syncs native tray and window language on settings load and on subsequent changes', async () => {
    mocks.getSettings.mockResolvedValueOnce({ success: true, data: { ...defaultSettings, language: 'en-US' } });
    await useSettingsStore.getState().loadSettings();
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('set_app_language', { language: 'en-US' }));

    await useSettingsStore.getState().updateSettings({ language: 'zh-CN' });
    await vi.waitFor(() => {
      const calls = mocks.invoke.mock.calls.filter(([command]) => command === 'set_app_language');
      expect(calls.at(-1)).toEqual(['set_app_language', { language: 'zh-CN' }]);
    });
  });

  it('persists rapid changes in order without losing a simultaneous appearance change', async () => {
    const settings = useSettingsStore.getState();
    await Promise.all([
      settings.updateSettings({ language: 'zh-CN' }),
      settings.updateSettings({ accentColor: '#8b5cf6' }),
      settings.updateSettings({ language: 'en-US' }),
    ]);

    const final = { language: 'en-US', accentColor: '#8b5cf6' };
    expect(useSettingsStore.getState().settings).toMatchObject(final);
    expect(mocks.updateSettings).toHaveBeenLastCalledWith(expect.objectContaining(final));
  });

  it('toggles capsule mode without a success popup', async () => {
    await useSettingsStore.getState().toggleCapsuleMode();

    expect(useSettingsStore.getState().settings.useCapsuleMode).toBe(true);
    expect(mocks.updateSettings).toHaveBeenCalledOnce();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('loads an absent close-to-tray preference as enabled and preserves an explicit false', async () => {
    mocks.getSettings.mockResolvedValue({ success: true, data: { ...defaultSettings } });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.closeToTray).toBe(true);
    mocks.getSettings.mockResolvedValue({ success: true, data: { ...defaultSettings, closeToTray: false } });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.closeToTray).toBe(false);
  });

  it('defaults usageTrackingEnabled to true for legacy settings and ignores removed transparent fields', async () => {
    const legacyPayload = {
      ...defaultSettings,
      usageTrackingEnabled: undefined,
      transparentEnabled: true,
      transparentLevel: 50,
    };
    mocks.getSettings.mockResolvedValue({ success: true, data: legacyPayload as unknown as Settings });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.usageTrackingEnabled).toBe(true);
    expect(useSettingsStore.getState().settingsLoaded).toBe(true);
    expect(document.body.classList.contains('transparent-mode')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--window-opacity')).toBe('');

    mocks.getSettings.mockResolvedValue({
      success: true,
      data: { ...defaultSettings, usageTrackingEnabled: false },
    });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.usageTrackingEnabled).toBe(false);
  });

  it('does not change close-to-tray when saving the preference fails', async () => {
    useSettingsStore.setState({ settings: { ...defaultSettings, closeToTray: true } });
    mocks.updateSettings.mockResolvedValue({ success: false, error: 'disk full' });
    await useSettingsStore.getState().updateSettings({ closeToTray: false });
    expect(useSettingsStore.getState().settings.closeToTray).toBe(true);
  });

  it('toggles autostart without a success popup', async () => {
    await useSettingsStore.getState().toggleAutoStart();

    expect(useSettingsStore.getState().settings.autoStart).toBe(true);
    expect(mocks.setAutostartEnabled).toHaveBeenCalledWith(true);
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('keeps autostart disabled when the development build rejects registration', async () => {
    mocks.setAutostartEnabled.mockResolvedValueOnce({ success: false, error: '请在正式安装版中设置' });
    await useSettingsStore.getState().toggleAutoStart();
    expect(useSettingsStore.getState().settings.autoStart).toBe(false);
    expect(mocks.updateSettings).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith('请在正式安装版中设置');
  });

  it('keeps the previous autostart state if the native call throws', async () => {
    useSettingsStore.setState({ settings: { ...defaultSettings, autoStart: true } });
    mocks.setAutostartEnabled.mockRejectedValueOnce(new Error('registry unavailable'));
    await useSettingsStore.getState().toggleAutoStart();
    expect(mocks.setAutostartEnabled).toHaveBeenCalledWith(false);
    expect(useSettingsStore.getState().settings.autoStart).toBe(true);
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });

  it('reflects the system state when saving the autostart preference fails', async () => {
    mocks.updateSettings.mockResolvedValueOnce({ success: false, error: 'disk full' });
    await useSettingsStore.getState().toggleAutoStart();
    expect(useSettingsStore.getState().settings.autoStart).toBe(true);
    expect(mocks.toastError).toHaveBeenCalledWith('自启动已更改，但保存设置失败，请稍后重试');
  });

  it('does not register autostart twice while an operation is pending', async () => {
    let finish!: (result: { success: boolean; data: boolean }) => void;
    mocks.setAutostartEnabled.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const first = useSettingsStore.getState().toggleAutoStart();
    await useSettingsStore.getState().toggleAutoStart();
    expect(mocks.setAutostartEnabled).toHaveBeenCalledOnce();
    finish({ success: true, data: true });
    await first;
    expect(useSettingsStore.getState().settings.autoStart).toBe(true);
  });

  it('loads system autostart instead of a stale saved preference', async () => {
    mocks.getSettings.mockResolvedValueOnce({ success: true, data: { ...defaultSettings, autoStart: true } });
    await useSettingsStore.getState().loadSettings();
    expect(mocks.getAutostartEnabled).toHaveBeenCalledOnce();
    expect(useSettingsStore.getState().settings.autoStart).toBe(false);
    expect(mocks.setAutostartEnabled).not.toHaveBeenCalled();
  });

  it('toggles window pinning without a success popup', async () => {
    await useSettingsStore.getState().toggleIsPinned();

    expect(useSettingsStore.getState().settings.isPinned).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith('set_window_topmost', { enabled: true });
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('stops the native topmost watchdog when window pinning is disabled', async () => {
    useSettingsStore.setState({
      settings: { ...defaultSettings, isPinned: true },
      loading: false,
    });

    await useSettingsStore.getState().toggleIsPinned();

    expect(useSettingsStore.getState().settings.isPinned).toBe(false);
    expect(mocks.invoke).toHaveBeenCalledWith('set_window_topmost', { enabled: false });
  });

  it('keeps the autostart error popup when the operation fails', async () => {
    mocks.setAutostartEnabled.mockResolvedValue({ success: false, error: 'permission denied' });

    await useSettingsStore.getState().toggleAutoStart();

    expect(mocks.toastError).toHaveBeenCalledWith('permission denied');
  });

  it('snaps to the current monitor using DPI-aware physical coordinates without a popup', async () => {
    useSettingsStore.setState({
      settings: {
        ...defaultSettings,
        isCollapsed: true,
        collapseMode: 'floating',
        useCapsuleMode: true,
      },
      loading: false,
    });

    await useSettingsStore.getState().setEdgeSnap(true, 'right');

    expect(mocks.setSize).toHaveBeenCalledWith(
      expect.objectContaining({ width: 30, height: 30 }),
    );
    expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(1, null);
    expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(2, {
      minWidth: 30,
      minHeight: 30,
      maxWidth: 30,
      maxHeight: 30,
    });
    expect(mocks.setPosition).toHaveBeenCalledWith(
      expect.objectContaining({ x: -45, y: 517 }),
    );
    expect(mocks.setSizeConstraints.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.setSize.mock.invocationCallOrder[0]);
    expect(mocks.setSize.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.setSizeConstraints.mock.invocationCallOrder[1]);
    expect(mocks.setSizeConstraints.mock.invocationCallOrder[1])
      .toBeLessThan(mocks.setPosition.mock.invocationCallOrder[0]);
    expect(useSettingsStore.getState().settings).toMatchObject({
      isEdgeSnapped: true,
      edgePosition: 'right',
    });
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it.each([
    { useCapsuleMode: false, expectedSize: { width: 550, height: 58.5 } },
    { useCapsuleMode: true, expectedSize: { width: 60, height: 60 } },
  ])(
    'locks a collapsed size without changing the native resizable style',
    async ({ useCapsuleMode, expectedSize }) => {
      useSettingsStore.setState({
        settings: {
          ...defaultSettings,
          useCapsuleMode,
        },
        loading: false,
      });

      await useSettingsStore.getState().toggleIsCollapsed();

      expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(1, null);
      expect(mocks.setSize).toHaveBeenCalledWith(
        expect.objectContaining(expectedSize),
      );
      expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(2, {
        minWidth: expectedSize.width,
        minHeight: expectedSize.height,
        maxWidth: expectedSize.width,
        maxHeight: expectedSize.height,
      });
      expect(mocks.setResizable).not.toHaveBeenCalled();
      expect(mocks.setSizeConstraints.mock.invocationCallOrder[0])
        .toBeLessThan(mocks.setSize.mock.invocationCallOrder[0]);
      expect(mocks.setSize.mock.invocationCallOrder[0])
        .toBeLessThan(mocks.setSizeConstraints.mock.invocationCallOrder[1]);
    },
  );

  it('restores expanded constraints without changing the native resizable style', async () => {
    localStorage.setItem(
      'expandedWindowSize',
      JSON.stringify({ width: 640, height: 840 }),
    );
    useSettingsStore.setState({
      settings: {
        ...defaultSettings,
        isCollapsed: true,
        collapseMode: 'floating',
        useCapsuleMode: true,
      },
      loading: false,
    });

    await useSettingsStore.getState().toggleIsCollapsed();

    expect(mocks.setSize).toHaveBeenCalledWith(
      expect.objectContaining({ width: 640, height: 840 }),
    );
    expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(1, null);
    expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(2, {
      minWidth: 400,
      minHeight: 700,
    });
    expect(mocks.setResizable).not.toHaveBeenCalled();
    expect(mocks.setSizeConstraints.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.setSize.mock.invocationCallOrder[0]);
    expect(mocks.setSize.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.setSizeConstraints.mock.invocationCallOrder[1]);
  });

  it('resizes to expanded geometry before mounting expanded DOM and animates on both Windows and macOS', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
    try {
      localStorage.setItem('expandedWindowSize', JSON.stringify({ width: 620, height: 820 }));
      useSettingsStore.setState({
        settings: {
          ...defaultSettings,
          animationsEnabled: true,
          isCollapsed: true,
          collapseMode: 'floating',
          useCapsuleMode: true,
        },
        loading: false,
      });

      const events: string[] = [];
      const unsubscribe = useSettingsStore.subscribe((state, prev) => {
        if (state.settings.collapseMode !== prev.settings.collapseMode) {
          events.push(`mode:${state.settings.collapseMode}`);
        }
      });
      mocks.invoke.mockImplementation(async (cmd: string, args?: { phase?: string }) => {
        if (cmd === 'set_window_expansion_phase' && args?.phase) {
          events.push(`native:${args.phase}`);
        }
      });
      mocks.setSize.mockImplementation(async () => {
        events.push(`resize:during-${useSettingsStore.getState().settings.collapseMode}`);
      });

      const expand = useSettingsStore.getState().toggleIsCollapsed();
      await vi.runAllTimersAsync();
      await expand;
      unsubscribe();

      expect(events).toEqual([
        'native:prepare',
        'resize:during-floating',
        'mode:expanded',
        'native:reveal',
        'native:reset',
      ]);
      expect(document.documentElement.dataset.windowTransition).toBeUndefined();
      expect(document.documentElement.dataset.windowExpansion).toBeUndefined();
      expect(document.documentElement.dataset.windowCollapse).toBeUndefined();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('skips collapse/expand transition delays and leaves no residual markers when animations are disabled', async () => {
    vi.useFakeTimers();
    try {
      useSettingsStore.setState({
        settings: {
          ...defaultSettings,
          animationsEnabled: false,
          isCollapsed: false,
          collapseMode: 'expanded',
          useCapsuleMode: true,
        },
        loading: false,
      });

      // Resolves immediately without advancing timers (no animation wait).
      await useSettingsStore.getState().toggleIsCollapsed();
      expect(useSettingsStore.getState().settings.collapseMode).toBe('floating');
      expect(mocks.invoke).not.toHaveBeenCalledWith('set_window_expansion_phase', expect.anything());
      expect(document.documentElement.dataset.windowTransition).toBeUndefined();
      expect(document.documentElement.dataset.windowCollapse).toBeUndefined();

      let modeDuringExpandResize: string | undefined;
      mocks.setSize.mockImplementationOnce(async () => {
        modeDuringExpandResize = useSettingsStore.getState().settings.collapseMode;
      });
      await useSettingsStore.getState().toggleIsCollapsed();
      expect(modeDuringExpandResize).toBe('floating');
      expect(useSettingsStore.getState().settings.collapseMode).toBe('expanded');
      expect(document.documentElement.dataset.windowTransition).toBeUndefined();
      expect(document.documentElement.dataset.windowExpansion).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('collapses to floating ball without blocking for a 2000ms WebGL logo-ready event', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
    try {
      useSettingsStore.setState({
        settings: {
          ...defaultSettings,
          animationsEnabled: true,
          floatingBallAnimationEnabled: true,
          isCollapsed: false,
          collapseMode: 'expanded',
          useCapsuleMode: true,
        },
        loading: false,
      });

      let settled = false;
      const collapse = useSettingsStore.getState().toggleIsCollapsed().then(() => { settled = true; });
      // Advance far less than the legacy 2000ms WebGL wait timeout without dispatching semidone-floating-logo-ready.
      await vi.advanceTimersByTimeAsync(400);
      await collapse;

      expect(settled).toBe(true);
      expect(useSettingsStore.getState().settings.collapseMode).toBe('floating');
      expect(document.documentElement.dataset.windowTransition).toBeUndefined();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('relocks the floating size after leaving edge snap', async () => {
    useSettingsStore.setState({
      settings: {
        ...defaultSettings,
        isCollapsed: true,
        collapseMode: 'floating',
        useCapsuleMode: true,
        isEdgeSnapped: true,
      },
      loading: false,
    });

    await useSettingsStore.getState().setEdgeSnap(false);

    expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(1, null);
    expect(mocks.setSize).toHaveBeenCalledWith(
      expect.objectContaining({ width: 60, height: 60 }),
    );
    expect(mocks.setSizeConstraints).toHaveBeenNthCalledWith(2, {
      minWidth: 60,
      minHeight: 60,
      maxWidth: 60,
      maxHeight: 60,
    });
    expect(mocks.setSizeConstraints.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.setSize.mock.invocationCallOrder[0]);
    expect(mocks.setSize.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.setSizeConstraints.mock.invocationCallOrder[1]);
  });

  it('updates the selected glass preset immediately and saves its exact recipe', async () => {
    await useSettingsStore.getState().setLiquidGlass({ preset: 'extreme' });
    const expected = { enabled: true, preset: 'extreme', blur: 4, refraction: 0, dispersion: true, strength: 0, rimWidth: .5, magnify: .07 };
    expect(useSettingsStore.getState().settings.liquidGlass).toEqual(expected);
    expect(mocks.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ liquidGlass: expected }));
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    await useSettingsStore.getState().setLiquidGlass({ enabled: false });
    expect(useSettingsStore.getState().settings.liquidGlass).toEqual({ ...expected, enabled: false });
  });

  it('restores the previous glass selection when a preset save fails', async () => {
    const previous = useSettingsStore.getState().settings.liquidGlass;
    mocks.updateSettings.mockResolvedValueOnce({ success: false, error: 'disk unavailable' });
    await useSettingsStore.getState().setLiquidGlass({ preset: 'extreme' });
    expect(useSettingsStore.getState().settings.liquidGlass).toEqual(previous);
  });

  it('migrates older custom glass settings to standard on load', async () => {
    mocks.getSettings.mockResolvedValue({ success: true, data: { ...defaultSettings, liquidGlass: { enabled: false, blur: 6, refraction: 42, dispersion: true } } });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.liquidGlass).toEqual({ enabled: false, preset: 'standard', blur: 9, refraction: 0, dispersion: false, strength: 0, rimWidth: .1, magnify: 0 });
  });

  it('loads older settings with a disabled default Zen mode', async () => {
    mocks.getSettings.mockResolvedValue({ success: true, data: defaultSettings });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.zenMode).toMatchObject({
      enabled: false, backgroundOpacity: 65, rowOpacity: 8,
    });
  });

  it('serializes rapid appearance updates and retains the latest colors and mode', async () => {
    let finishFirst!: (value: { success: boolean }) => void;
    mocks.updateSettings.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
    const first = useSettingsStore.getState().setZenMode({ enabled: true, textColor: '#112233' });
    await vi.waitFor(() => expect(mocks.updateSettings).toHaveBeenCalledTimes(1));
    const second = useSettingsStore.getState().setZenMode({ textColor: '#aabbcc', backgroundOpacity: 0 });
    expect(mocks.updateSettings).toHaveBeenCalledTimes(1);
    expect(useSettingsStore.getState().settings.zenMode).toMatchObject({
      enabled: true, textColor: '#aabbcc', backgroundOpacity: 0,
    });
    finishFirst({ success: true });
    await Promise.all([first, second]);
    expect(mocks.updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      zenMode: expect.objectContaining({ enabled: true, textColor: '#aabbcc', backgroundOpacity: 0 }),
    }));
  });

  it('rolls back failed zen-mode saves while preserving an unrelated setting change', async () => {
    mocks.updateSettings.mockResolvedValue({ success: false, error: '磁盘写入失败' });
    const save = useSettingsStore.getState().setZenMode({ enabled: true });
    useSettingsStore.setState((state) => ({ settings: { ...state.settings, theme: 'dark' } }));
    await save;
    expect(useSettingsStore.getState().settings.zenMode).toBeUndefined();
    expect(useSettingsStore.getState().settings.theme).toBe('dark');
    expect(mocks.toastError).toHaveBeenCalledWith('磁盘写入失败');
  });

  it('finishes in full mode when Zen is disabled during a pending entry resize', async () => {
    useSettingsStore.setState((state) => ({ settings: { ...state.settings, zenMode: {
      enabled: true, active: false, fontSize: 15, textColor: '#ffffff', rowColor: '#ffffff',
      backgroundColor: '#000000', backgroundOpacity: 65, rowOpacity: 8,
    } } }));
    let finishResize!: () => void;
    mocks.setZenWindowMode.mockImplementationOnce(() => new Promise<void>((resolve) => { finishResize = resolve; }));
    const enter = useSettingsStore.getState().setZenMode({ active: true });
    await vi.waitFor(() => expect(mocks.setZenWindowMode).toHaveBeenCalledWith(true));
    const disable = useSettingsStore.getState().setZenMode({ enabled: false });
    finishResize();
    await Promise.all([enter, disable]);
    expect(useSettingsStore.getState().settings.zenMode).toMatchObject({ enabled: false, active: false });
    expect(mocks.setZenWindowMode).toHaveBeenLastCalledWith(false);
  });

  it('migrates the former setting name and retains its colors', async () => {
    mocks.getSettings.mockResolvedValue({ success: true, data: {
      ...defaultSettings, minimalMode: { enabled: true, textColor: '#abcdef' },
    } });
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().settings.zenMode).toMatchObject({
      enabled: true, active: false, fontSize: 15, textColor: '#abcdef',
    });
    expect(useSettingsStore.getState().settings.minimalMode).toBeUndefined();
  });

});

it.each(['pink', 'glass'])('migrates removed theme %s to light while retaining other preferences', async theme => {
  mocks.getSettings.mockResolvedValue({ success: true, data: { ...defaultSettings, theme, username: '保留资料' } });
  await useSettingsStore.getState().loadSettings();
  expect(useSettingsStore.getState().settings.theme).toBe('light');
  expect(useSettingsStore.getState().settings.username).toBe('保留资料');
});

it('persists and reloads an optional accent color while preserving other preferences', async () => {
  useSettingsStore.setState({ settings: { ...defaultSettings, closeToTray: false } });
  await useSettingsStore.getState().updateSettings({ accentColor: '#8B5CF6' });
  const saved = mocks.updateSettings.mock.lastCall?.[0];
  expect(saved.accentColor).toBe('#8b5cf6');
  expect(saved.closeToTray).toBe(false);
  mocks.getSettings.mockResolvedValue({ success: true, data: saved });
  await useSettingsStore.getState().loadSettings();
  expect(useSettingsStore.getState().settings.accentColor).toBe('#8b5cf6');
  await useSettingsStore.getState().updateSettings({ accentColor: undefined });
  expect(mocks.updateSettings.mock.lastCall?.[0].accentColor).toBeUndefined();
});

it('loads legacy settings without fontConfig as defaults and persists/resets 4-scene fontConfig', async () => {
  mocks.getSettings.mockResolvedValue({ success: true, data: { ...defaultSettings } });
  await useSettingsStore.getState().loadSettings();
  expect(useSettingsStore.getState().settings.fontConfig).toEqual({
    ui: { zh: 'system', en: 'system' },
    task: { zh: 'system', en: 'system' },
    numeric: { zh: 'system', en: 'system' },
    zen: { zh: 'system', en: 'system' },
  });

  await useSettingsStore.getState().setFontConfig({
    ui: { zh: 'lxgw-wenkai', en: 'inter' },
    task: { zh: 'kaiti', en: 'lora' },
    numeric: { zh: 'system', en: 'jetbrains-mono' },
    zen: { zh: 'rounded', en: 'system-serif' },
  });
  const saved = mocks.updateSettings.mock.lastCall?.[0];
  expect(saved.fontConfig).toEqual({
    ui: { zh: 'lxgw-wenkai', en: 'inter' },
    task: { zh: 'kaiti', en: 'lora' },
    numeric: { zh: 'system', en: 'jetbrains-mono' },
    zen: { zh: 'rounded', en: 'system-serif' },
  });

  mocks.getSettings.mockResolvedValue({ success: true, data: saved });
  await useSettingsStore.getState().loadSettings();
  expect(useSettingsStore.getState().settings.fontConfig).toEqual(saved.fontConfig);

  await useSettingsStore.getState().resetFontConfig();
  expect(useSettingsStore.getState().settings.fontConfig).toEqual({
    ui: { zh: 'system', en: 'system' },
    task: { zh: 'system', en: 'system' },
    numeric: { zh: 'system', en: 'system' },
    zen: { zh: 'system', en: 'system' },
  });
});
