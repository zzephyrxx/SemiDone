// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Home from './Home';
import { useSettingsStore } from '../store/settingsStore';
import { useTaskStore } from '../store/taskStore';
import { useUsageStore } from '../store/usageStore';

const originalSettings = useSettingsStore.getState();
const originalUsage = useUsageStore.getState();

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  useTaskStore.setState({
    tasks: [],
    filteredTasks: [],
    loading: false,
    loadTasks: vi.fn().mockResolvedValue(undefined),
  });
});

afterEach(() => {
  cleanup();
  useSettingsStore.setState(originalSettings);
  useUsageStore.setState(originalUsage);
  vi.unstubAllGlobals();
});

it('hides the usage summary footer and avoids loading usage data when usageTrackingEnabled is false', () => {
  const loadUsageData = vi.fn().mockResolvedValue(undefined);
  useUsageStore.setState({
    ...originalUsage,
    loadUsageData,
    calculateStats: vi.fn(),
  });
  useSettingsStore.setState(state => ({
    ...state,
    settings: { ...state.settings, usageTrackingEnabled: false },
  }));

  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

  const overview = screen.getByRole('region', { name: '任务概览' });
  expect(overview).toHaveClass('home-overview--compact');
  expect(screen.queryByText(/今日使用/)).not.toBeInTheDocument();
  expect(loadUsageData).not.toHaveBeenCalled();

  act(() => {
    useSettingsStore.setState(state => ({
      ...state,
      settings: { ...state.settings, usageTrackingEnabled: true },
    }));
  });

  const fullOverview = screen.getByRole('region', { name: '任务与使用概览' });
  expect(fullOverview).not.toHaveClass('home-overview--compact');
  expect(screen.getByText(/今日使用/)).toBeVisible();
  expect(loadUsageData).toHaveBeenCalled();
});
