// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppearanceSettingsSection from './AppearanceSettingsSection';
import LiquidGlassRuntime from '../LiquidGlassRuntime';
import { useSettingsStore } from '../../store/settingsStore';
import { settingsApi } from '../../api/localStorage';
import { cloneDefaultFontConfig } from '../../utils/fontConfig';
import type { Settings } from '../../types';

const baseSettings: Settings = {
  theme: 'light',
  liquidGlass: { enabled: true, blur: 6, refraction: 42, dispersion: true },
  notifications: true,
  autoSave: true,
  isPinned: false,
  isCollapsed: false,
  collapseMode: 'expanded',
  useCapsuleMode: false,
  fontScale: 100,
  fontConfig: cloneDefaultFontConfig(),
};

const noopActions = {
  onThemeChange: vi.fn(),
  onLiquidGlassChange: vi.fn(),
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  useSettingsStore.setState({ settings: { ...baseSettings, animationsEnabled: true } });
});

afterEach(() => {
  cleanup();
  document.getElementById('font-settings-css-test')?.remove();
  vi.unstubAllGlobals();
});

describe('font settings dialog', () => {
  function Harness() {
    const settings = useSettingsStore(state => state.settings);
    return (
      <>
        <LiquidGlassRuntime />
        <AppearanceSettingsSection settings={settings} {...noopActions}
          onFontConfigChange={config => void useSettingsStore.getState().setFontConfig(config)} />
      </>
    );
  }

  it('opens from a compact row, previews all three fonts, persists choices and resets in the dialog', async () => {
    render(<Harness />);
    const fontRow = screen.getByText('字体').closest('.settings-tile')!;
    const trigger = within(fontRow as HTMLElement).getByRole('button', { name: '自定义' });
    expect(trigger.parentElement).toHaveClass('glass-action');
    expect(fontRow).not.toHaveTextContent('系统默认');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '重置字体' })).not.toBeInTheDocument();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: '字体' });
    expect(dialog.querySelector('.ui-surface')).toHaveAttribute('data-material', 'glass');
    expect(dialog.querySelector('.rdev-glass-layer')).toBeInTheDocument();
    act(() => useSettingsStore.setState(state => ({
      settings: { ...state.settings, liquidGlass: { ...state.settings.liquidGlass, enabled: false } },
    })));
    expect(dialog.querySelector('.ui-surface')).toHaveAttribute('data-material', 'solid');
    expect(dialog.querySelector('.rdev-glass-layer')).not.toBeInTheDocument();
    act(() => useSettingsStore.setState(state => ({
      settings: { ...state.settings, liquidGlass: { ...state.settings.liquidGlass, enabled: true } },
    })));
    expect(dialog.querySelector('.ui-surface')).toHaveAttribute('data-material', 'glass');
    expect(within(dialog).getAllByRole('combobox').map(control => control.getAttribute('aria-label')))
      .toEqual(['中文字体', '英文字体', '数字字体']);
    const reset = within(dialog).getByRole('button', { name: '重置字体' });
    expect(reset).toBeDisabled();
    expect(reset.parentElement).toHaveAttribute('title', '重置字体');
    expect(reset).toContainElement(reset.querySelector('svg'));
    expect(within(dialog).getByText('SemiDone')).toBeVisible();
    expect(within(dialog).getByText('专注眼前的一件事')).toBeVisible();

    const choose = (label: string, optionLabel: string, count: number, font: string) => {
      fireEvent.click(within(dialog).getByRole('combobox', { name: label }));
      const list = screen.getByRole('listbox', { name: label });
      expect(within(list).getAllByRole('option')).toHaveLength(count);
      const option = within(list).getByRole('option', { name: optionLabel });
      expect(option.querySelector('span')?.style.fontFamily).toContain(font);
      fireEvent.click(option);
    };
    choose('中文字体', '霞鹜文楷', 5, 'LXGW WenKai Lite');
    choose('英文字体', 'Lora', 7, 'Lora');
    choose('数字字体', 'JetBrains Mono', 7, 'JetBrains Mono');

    await waitFor(async () => {
      expect((await settingsApi.getSettings()).data?.fontConfig)
        .toEqual({ zh: 'lxgw-wenkai', en: 'lora', numeric: 'jetbrains-mono' });
    });

    const rootStyle = document.documentElement.style;
    const mixed = rootStyle.getPropertyValue('--font-ui');
    expect(mixed).toContain("'Lora', 'LXGW WenKai Lite'");
    expect(rootStyle.getPropertyValue('--font-task')).toBe(mixed);
    expect(rootStyle.getPropertyValue('--font-zen')).toBe(mixed);
    expect(within(dialog).getByText('25:00 / 12').style.fontFamily).toContain('JetBrains Mono');
    expect(fontRow).not.toHaveTextContent('霞鹜文楷 · Lora · JetBrains Mono');

    fireEvent.click(reset);
    await waitFor(() => expect(reset).toBeDisabled());
    expect(useSettingsStore.getState().settings.fontConfig).toEqual(cloneDefaultFontConfig());
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
    expect(trigger).toHaveFocus();
  });

  it('shows only English and numeric fields in English, and closes the menu before the dialog on Escape', () => {
    act(() => useSettingsStore.setState({ settings: { ...baseSettings, language: 'en-US' } }));
    render(<Harness />);
    const fontRow = screen.getByText('Fonts').closest('.settings-tile')!;
    const trigger = within(fontRow as HTMLElement).getByRole('button', { name: 'Custom' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Fonts' });
    expect(within(dialog).getAllByRole('combobox').map(control => control.getAttribute('aria-label')))
      .toEqual(['English Font', 'Numeric Font']);
    expect(within(dialog).getByRole('button', { name: 'Reset Fonts' })).toBeDisabled();
    expect(dialog.textContent).not.toMatch(/\p{Script=Han}/u);
    const picker = within(dialog).getByRole('combobox', { name: 'English Font' });
    fireEvent.keyDown(picker, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeVisible();
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(dialog).toBeVisible();
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(dialog).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('uses the configured slots for both wordmarks, task text and tabular numbers', () => {
    const style = document.createElement('style');
    style.id = 'font-scene-css-test';
    style.textContent = ['ui.css', 'workspace.css', 'zenMode.css', 'macosRefresh.css']
      .map((name) => readFileSync(resolve('src/styles', name), 'utf8'))
      .join('\n');
    document.head.append(style);

    useSettingsStore.setState((state) => ({
      settings: {
        ...state.settings,
        fontConfig: { zh: 'lxgw-wenkai', en: 'inter', numeric: 'jetbrains-mono' },
      },
    }));

    const { container } = render(
      <>
        <LiquidGlassRuntime />
        <div className="workspace-shell">
          <span className="workspace-wordmark">SemiDone</span>
          <div className="task-card">
            <h3>待办标题</h3>
          </div>
          <div className="overview-metric">
            <strong>12</strong>
          </div>
          <div className="usage-focus-card">
            <div className="font-mono">25:00</div>
          </div>
        </div>
        <div className="zen-mode">
          <header className="zen-toolbar">
            <span className="zen-drag-label">SemiDone</span>
          </header>
          <main className="zen-task-list">
            <span className="zen-task-title">专注一项任务</span>
          </main>
          <div className="zen-appearance-panel">
            <div className="zen-preview">
              <span className="zen-task-title">预览任务</span>
            </div>
          </div>
        </div>
      </>,
    );

    const mainWordmarkFont = getComputedStyle(container.querySelector('.workspace-wordmark')!).fontFamily;
    const zenWordmarkFont = getComputedStyle(container.querySelector('.zen-drag-label')!).fontFamily;
    const taskTitleFont = getComputedStyle(container.querySelector('.task-card h3')!).fontFamily;
    const overviewNumberStyle = getComputedStyle(container.querySelector('.overview-metric strong')!);
    const pomodoroNumberStyle = getComputedStyle(
      container.querySelector('.usage-focus-card .font-mono')!,
    );
    const zenTaskFont = getComputedStyle(
      container.querySelector('.zen-task-list .zen-task-title')!,
    ).fontFamily;
    const zenPreviewFont = getComputedStyle(
      container.querySelector('.zen-preview .zen-task-title')!,
    ).fontFamily;

    expect(mainWordmarkFont).toContain('--font-ui');
    expect(zenWordmarkFont).toContain('--font-ui');
    expect(taskTitleFont).toContain('--font-task');
    expect(overviewNumberStyle.fontFamily).toContain('--font-numeric');
    expect(overviewNumberStyle.fontVariantNumeric).toBe('tabular-nums');
    expect(pomodoroNumberStyle.fontFamily).toContain('--font-numeric');
    expect(pomodoroNumberStyle.fontVariantNumeric).toBe('tabular-nums');
    expect(zenTaskFont).toContain('--font-zen');
    expect(zenPreviewFont).toBe(zenTaskFont);
  });
});
