// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notification = vi.hoisted(() => ({ info: vi.fn(), invoke: vi.fn().mockResolvedValue(undefined) }));
vi.mock('sonner', () => ({ toast: { info: notification.info } }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: notification.invoke }));

const persistenceMocks = vi.hoisted(() => ({
  clearPersistedUsageData: vi.fn(),
  loadPersistedUsageData: vi.fn(),
  savePersistedPomodoro: vi.fn(),
  savePersistedUsageData: vi.fn(),
}));

vi.mock('../services/usagePersistence', () => persistenceMocks);

import { useUsageStore } from './usageStore';
import { useSettingsStore } from './settingsStore';

const defaultPomodoro = { ...useUsageStore.getState().pomodoro };

function localDate(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day).toLocaleDateString('zh-CN');
}

function resetStore(): void {
  useUsageStore.setState({
    usageRecords: [],
    currentSession: null,
    stats: {
      today: 0,
      thisWeek: 0,
      thisMonth: 0,
      averageDaily: 0,
      totalSessions: 0,
      longestSession: 0,
    },
    weeklyUsage: {},
    monthlyUsage: {},
    pomodoro: { ...defaultPomodoro },
    pomodoroInterval: null,
    isTrackingEnabled: false,
    isUsageDataLoaded: false,
    sessionStartTime: 0,
    dailyStartTime: 0,
    dailyStartDate: null,
  });
}

describe('usage tracking statistics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 21, 10, 0, 0));
    persistenceMocks.clearPersistedUsageData.mockResolvedValue(true);
    persistenceMocks.savePersistedUsageData.mockResolvedValue(true);
    persistenceMocks.savePersistedPomodoro.mockResolvedValue(true);
    persistenceMocks.loadPersistedUsageData.mockReset();
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, usageTrackingEnabled: true, language: 'zh-CN', notifications: true },
      settingsLoaded: false,
    }));
    resetStore();
  });

  afterEach(() => {
    useUsageStore.getState().clearAllData();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('starts the next phase on time and sends the completion message in the current language', () => {
    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US', collapseMode: 'bar' } }));
    useUsageStore.setState({ pomodoro: { ...defaultPomodoro, timeLeft: 1, breakDuration: 1 } });
    useUsageStore.getState().startPomodoro();
    vi.advanceTimersByTime(1000);
    expect(useUsageStore.getState().pomodoro).toMatchObject({ currentMode: 'break', cycle: 1, isActive: true, timeLeft: 60 });
    expect(notification.info).toHaveBeenCalledWith('Focus session complete. Time for a break.');
    expect(notification.invoke).toHaveBeenCalledWith('notify_pomodoro', {
      title: 'Pomodoro', body: 'Focus session complete. Time for a break.',
    });
    useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'zh-CN' } }));
    vi.advanceTimersByTime(60_000);
    expect(useUsageStore.getState().pomodoro.currentMode).toBe('work');
    expect(notification.info).toHaveBeenLastCalledWith('休息结束，开始下一轮专注。');
  });

  it('removes impossible 5.0.0 daily totals while preserving valid history', async () => {
    const monday = localDate(2026, 7, 20);
    const today = localDate(2026, 7, 21);
    persistenceMocks.loadPersistedUsageData.mockResolvedValue({
      schemaVersion: 1,
      usageRecords: [],
      weeklyUsage: { [monday]: 127, [today]: 5_586 },
      monthlyUsage: { [monday]: 127, [today]: 5_586 },
      dailyStartDate: localDate(2026, 7, 17),
      dailyStartTime: new Date(2026, 6, 17, 12, 54).getTime(),
      pomodoro: { ...defaultPomodoro },
    });

    await useUsageStore.getState().loadUsageData();

    const state = useUsageStore.getState();
    expect(state.stats).toMatchObject({
      today: 0,
      thisWeek: 127,
      thisMonth: 127,
      averageDaily: 127,
    });
    expect(state.weeklyUsage[today]).toBeUndefined();
    expect(state.monthlyUsage[today]).toBeUndefined();
    expect(state.dailyStartTime).toBe(0);
  });

  it('adds only new whole minutes and never counts the same interval twice', () => {
    const today = localDate(2026, 7, 21);
    useUsageStore.setState({
      isUsageDataLoaded: true,
      weeklyUsage: { [today]: 10 },
      monthlyUsage: { [today]: 10 },
    });

    useUsageStore.getState().startTracking();
    vi.setSystemTime(new Date(2026, 6, 21, 10, 2, 30));
    useUsageStore.getState().calculateStats();
    expect(useUsageStore.getState().stats.today).toBe(12);

    useUsageStore.getState().calculateStats();
    expect(useUsageStore.getState().stats.today).toBe(12);

    vi.setSystemTime(new Date(2026, 6, 21, 10, 3, 0));
    useUsageStore.getState().calculateStats();
    expect(useUsageStore.getState().stats.today).toBe(13);
  });

  it('splits a running session across local calendar days', () => {
    vi.setSystemTime(new Date(2026, 6, 21, 23, 58, 30));
    useUsageStore.setState({ isUsageDataLoaded: true });
    useUsageStore.getState().startTracking();

    vi.setSystemTime(new Date(2026, 6, 22, 0, 0, 30));
    useUsageStore.getState().calculateStats();

    const state = useUsageStore.getState();
    expect(state.weeklyUsage[localDate(2026, 7, 21)]).toBe(1);
    expect(state.weeklyUsage[localDate(2026, 7, 22)]).toBe(1);
    expect(state.stats.today).toBe(1);
  });

  it('does not let a delayed legacy load replace an active session timestamp', async () => {
    const today = localDate(2026, 7, 21);
    let resolveLoad!: (value: unknown) => void;
    persistenceMocks.loadPersistedUsageData.mockReturnValue(new Promise((resolve) => {
      resolveLoad = resolve;
    }));

    useUsageStore.getState().startTracking();
    const loading = useUsageStore.getState().loadUsageData();
    vi.setSystemTime(new Date(2026, 6, 21, 10, 2, 0));
    resolveLoad({
      schemaVersion: 1,
      usageRecords: [],
      weeklyUsage: { [today]: 5_586 },
      monthlyUsage: { [today]: 5_586 },
      dailyStartDate: localDate(2026, 7, 17),
      dailyStartTime: new Date(2026, 6, 17, 12, 54).getTime(),
      pomodoro: { ...defaultPomodoro },
    });
    await loading;

    const state = useUsageStore.getState();
    expect(state.stats.today).toBe(2);
    expect(state.sessionStartTime).toBe(new Date(2026, 6, 21, 10, 2, 0).getTime());
  });

  it('stops tracking without writing disk, blocks visibilitychange/load auto-restart, and preserves history when usageTrackingEnabled is disabled', async () => {
    const today = localDate(2026, 7, 21);
    useUsageStore.setState({
      isUsageDataLoaded: true,
      weeklyUsage: { [today]: 42 },
      monthlyUsage: { [today]: 42 },
      stats: {
        today: 42,
        thisWeek: 42,
        thisMonth: 42,
        averageDaily: 42,
        totalSessions: 1,
        longestSession: 42,
      },
    });

    useUsageStore.getState().startTracking();
    expect(useUsageStore.getState().isTrackingEnabled).toBe(true);
    persistenceMocks.savePersistedUsageData.mockClear();

    // Disable usage tracking via settingsStore
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, usageTrackingEnabled: false },
      settingsLoaded: true,
    }));

    expect(useUsageStore.getState().isTrackingEnabled).toBe(false);
    expect(persistenceMocks.savePersistedUsageData).not.toHaveBeenCalled();
    // Historical data is preserved in memory
    expect(useUsageStore.getState().weeklyUsage[today]).toBe(42);
    expect(useUsageStore.getState().stats.today).toBe(42);

    // Direct startTracking, visibilitychange, and window load must all be gated
    useUsageStore.getState().startTracking();
    expect(useUsageStore.getState().isTrackingEnabled).toBe(false);

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('load'));
    await Promise.resolve();

    vi.advanceTimersByTime(5 * 60_000);
    expect(useUsageStore.getState().isTrackingEnabled).toBe(false);
    expect(useUsageStore.getState().stats.today).toBe(42);
    expect(persistenceMocks.savePersistedUsageData).not.toHaveBeenCalled();

    // Re-enabling usage tracking resumes recording and keeps history intact
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, usageTrackingEnabled: true, language: 'zh-CN', notifications: true },
    }));
    await Promise.resolve();
    await Promise.resolve();
    expect(useUsageStore.getState().isTrackingEnabled).toBe(true);
    expect(useUsageStore.getState().weeklyUsage[today]).toBe(42);
  });

  it('waits for settings and historical usage before starting on visibility changes', async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    const historicalDay = localDate(2026, 7, 20);
    let completeLoad!: (data: unknown) => void;
    persistenceMocks.loadPersistedUsageData.mockReturnValue(new Promise(resolve => {
      completeLoad = resolve;
    }));

    document.dispatchEvent(new Event('visibilitychange'));
    expect(persistenceMocks.loadPersistedUsageData).not.toHaveBeenCalled();
    expect(useUsageStore.getState().isTrackingEnabled).toBe(false);

    useSettingsStore.setState({ settingsLoaded: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(persistenceMocks.loadPersistedUsageData).toHaveBeenCalledTimes(1);
    expect(useUsageStore.getState().isTrackingEnabled).toBe(false);
    expect(persistenceMocks.savePersistedUsageData).not.toHaveBeenCalled();

    completeLoad({ usageRecords: [], weeklyUsage: { [historicalDay]: 42 }, monthlyUsage: {}, pomodoro: defaultPomodoro });
    await useUsageStore.getState().loadUsageData();
    expect(useUsageStore.getState().isTrackingEnabled).toBe(true);
    expect(persistenceMocks.savePersistedUsageData).toHaveBeenLastCalledWith(
      expect.objectContaining({ weeklyUsage: { [historicalDay]: 42 } }),
      expect.any(Function),
    );
  });

  it('saves Pomodoro changes without advancing or saving usage history when tracking is disabled', () => {
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, usageTrackingEnabled: false },
      settingsLoaded: true,
    }));
    useUsageStore.getState().updatePomodoroSettings({ workDuration: 40 });
    expect(persistenceMocks.savePersistedPomodoro).toHaveBeenLastCalledWith(
      expect.objectContaining({ workDuration: 40, timeLeft: 2400 }),
    );
    expect(persistenceMocks.savePersistedUsageData).not.toHaveBeenCalled();
  });
});
