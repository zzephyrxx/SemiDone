// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
  expect(fullOverview.querySelector('.usage-summary')).toHaveAttribute('data-pomodoro-active', 'false');
  expect(loadUsageData).toHaveBeenCalled();
});

it('applies the 10px today usage size inside workspace-shell without being overridden by workspace-page button typography', () => {
  const style = document.createElement('style');
  style.textContent = ['workspace.css', 'ui.css', 'macosRefresh.css']
    .map(name => readFileSync(resolve('src/styles', name), 'utf8'))
    .join('\n');
  document.head.append(style);

  try {
    useUsageStore.setState({
      ...originalUsage,
      loadUsageData: vi.fn().mockResolvedValue(undefined),
      calculateStats: vi.fn(),
      pomodoro: { ...originalUsage.pomodoro, isActive: false },
    });
    useSettingsStore.setState(state => ({
      ...state,
      settings: { ...state.settings, usageTrackingEnabled: true },
    }));

    const { container } = render(
      <MemoryRouter>
        <div className="workspace-shell">
          <Home />
        </div>
      </MemoryRouter>,
    );

    const summaryButton = container.querySelector('.usage-summary') as HTMLButtonElement | null;
    expect(summaryButton).not.toBeNull();
    expect(summaryButton).toHaveAttribute('data-pomodoro-active', 'false');
    expect(getComputedStyle(summaryButton!).fontSize).toBe('calc(10px * var(--ui-font-scale, 1))');
    expect(getComputedStyle(screen.getByText(/今日使用/)).fontSize).toBe('calc(10px * var(--ui-font-scale, 1))');
    expect(getComputedStyle(summaryButton!.querySelector('strong')!).fontSize).toBe('calc(10px * var(--ui-font-scale, 1))');
    expect(summaryButton!.querySelector('.usage-summary-state')).toBeNull();
    expect(summaryButton!.querySelector('[data-animated-icon="chevron-right"]')).toBeNull();

    act(() => {
      useUsageStore.setState(state => ({
        ...state,
        pomodoro: { ...state.pomodoro, isActive: true },
      }));
    });

    expect(summaryButton).toHaveAttribute('data-pomodoro-active', 'true');
    expect(getComputedStyle(summaryButton!).fontSize).toBe('calc(11px * var(--ui-font-scale, 1))');
    expect(summaryButton!.querySelector('.usage-summary-state')).not.toBeNull();
    expect(summaryButton!.querySelector('[data-animated-icon="chevron-right"]')).toBeNull();
  } finally {
    style.remove();
  }
});

it('suppresses glass resize highlight spans and inner border on home-overview to prevent dark-mode white edge flicker', () => {
  const macosRefreshCss = readFileSync(resolve('src/styles', 'macosRefresh.css'), 'utf8');
  expect(macosRefreshCss).toMatch(/:is\(\.home-overview,\s*\.settings-sections section\.card,\s*\.settings-sections \.zen-settings-panel\)\.ui-surface\s*>\s*\.rdev-glass-layer\s*>\s*span\s*\{\s*display:\s*none;\s*\}/);
  expect(macosRefreshCss).toMatch(/:is\(\.home-overview,\s*\.settings-sections section\.card,\s*\.settings-sections \.zen-settings-panel\)\.ui-surface\s*>\s*\.rdev-glass-layer\s+\.glass\s*\{\s*border:\s*0;\s*\}/);
});
