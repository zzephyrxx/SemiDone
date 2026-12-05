// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import UsageStats from './UsageStats';
import { useUsageStore } from '../store/usageStore';
import { useSettingsStore } from '../store/settingsStore';

const originalUsage = useUsageStore.getState();
const originalSettings = useSettingsStore.getState();

beforeEach(() => {
  useSettingsStore.setState(state => ({
    ...state,
    settings: { ...state.settings, usageTrackingEnabled: true },
  }));
});

afterEach(() => {
  cleanup();
  useUsageStore.setState(originalUsage);
  useSettingsStore.setState(originalSettings);
});

it('shows four hour-based metric cards, bottom disable-tracking button, and removes all optical layers when glass is disabled', () => {
  const updateSettings = vi.fn().mockResolvedValue(undefined);
  useUsageStore.setState({
    ...originalUsage,
    usageRecords: [],
    weeklyUsage: {},
    monthlyUsage: {},
    stats: { ...originalUsage.stats, today: 45, averageDaily: 90, thisWeek: 120, thisMonth: 605 },
    loadUsageData: vi.fn().mockResolvedValue(undefined),
    calculateStats: vi.fn(),
  });
  useSettingsStore.setState(state => ({
    ...state,
    updateSettings,
    settings: {
      ...state.settings,
      usageTrackingEnabled: true,
      liquidGlass: { ...state.settings.liquidGlass, enabled: true },
    },
  }));
  render(<UsageStats />);
  const overview = screen.getByLabelText('使用概览');
  expect(Array.from(overview.querySelectorAll('strong')).map(el => el.textContent)).toEqual([
    '0.8 小时',
    '1.5 小时',
    '2.0 小时',
    '10.1 小时',
  ]);
  expect(overview.querySelectorAll('[data-material="glass"]')).toHaveLength(4);
  act(() =>
    useSettingsStore.setState(state => ({
      settings: { ...state.settings, liquidGlass: { ...state.settings.liquidGlass, enabled: false } },
    })),
  );
  expect(document.querySelector('.rdev-glass-layer')).toBeNull();
  expect(overview.querySelectorAll('[data-material="solid"]')).toHaveLength(4);

  const disableBtn = screen.getByRole('button', { name: '关闭记录' });
  expect(disableBtn).toBeVisible();
  fireEvent.click(disableBtn);
  expect(updateSettings).toHaveBeenCalledWith({ usageTrackingEnabled: false });
});

it('switches the dashboard and timer settings to English and keeps Pomodoro visible with tracking off', () => {
  const updateSettings = vi.fn(async (updates) => {
    useSettingsStore.setState(state => ({ settings: { ...state.settings, ...updates } }));
  });
  useSettingsStore.setState({ updateSettings });
  useUsageStore.setState({
    stats: { ...originalUsage.stats, today: 85 },
    loadUsageData: vi.fn().mockResolvedValue(undefined),
    calculateStats: vi.fn(),
    isTrackingEnabled: true,
  });
  const view = render(<UsageStats />);
  act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } })));
  expect(screen.getByLabelText('Usage overview')).toHaveTextContent('1.4 h');
  expect(screen.getAllByLabelText('1h 25m')).toHaveLength(1);
  expect(screen.getByText('Recording')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Usage trend' })).toBeVisible();
  expect(view.container.innerHTML).not.toMatch(/\p{Script=Han}/u);

  fireEvent.click(screen.getByRole('button', { name: 'Pause Tracking' }));
  expect(screen.queryByLabelText('Usage overview')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Pomodoro', level: 2 })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Start' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Enable Tracking' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Pomodoro settings' }));
  const dialog = screen.getByRole('dialog', { name: 'Pomodoro settings' });
  expect(dialog).toHaveTextContent('Long break interval');
  expect(dialog.innerHTML).not.toMatch(/\p{Script=Han}/u);
});

it('hides usage statistics while preserving pomodoro and shows an enable-tracking button at the bottom right when disabled', () => {
  const loadUsageData = vi.fn().mockResolvedValue(undefined);
  const updateSettings = vi.fn().mockResolvedValue(undefined);
  useUsageStore.setState({
    ...originalUsage,
    loadUsageData,
    calculateStats: vi.fn(),
  });
  useSettingsStore.setState(state => ({
    ...state,
    updateSettings,
    settings: { ...state.settings, usageTrackingEnabled: false },
  }));

  render(<UsageStats />);

  expect(screen.getByRole('heading', { name: '番茄钟', level: 2 })).toBeVisible();
  expect(screen.queryByLabelText('使用概览')).not.toBeInTheDocument();
  expect(screen.queryByText('专注足迹')).not.toBeInTheDocument();
  expect(screen.queryByText('使用频率')).not.toBeInTheDocument();
  expect(screen.queryByText('记录中')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '关闭记录' })).not.toBeInTheDocument();
  expect(loadUsageData).toHaveBeenCalledTimes(1);

  const enableBtn = screen.getByRole('button', { name: '启用记录' });
  expect(enableBtn).toBeVisible();
  expect(enableBtn.closest('.usage-focus-card')).not.toBeNull();
  fireEvent.click(enableBtn);
  expect(updateSettings).toHaveBeenCalledWith({ usageTrackingEnabled: true });
});
