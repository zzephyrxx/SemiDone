// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GeneralSettingsSection from './GeneralSettingsSection';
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
  document.getElementById('font-scene-css-test')?.remove();
  vi.unstubAllGlobals();
});

describe('4-scene font settings controls', () => {
  it('shows both Chinese and English pickers per scene in Chinese mode, previews option font styles, updates runtime CSS variables, and resets cleanly', async () => {
    function Harness() {
      const current = useSettingsStore((state) => state.settings);
      return (
        <>
          <LiquidGlassRuntime />
          <AppearanceSettingsSection
            settings={current}
            {...noopActions}
            onFontConfigChange={(fontConfig) =>
              void useSettingsStore.getState().setFontConfig(fontConfig)
            }
          />
        </>
      );
    }

    render(<Harness />);

    const resetButton = screen.getByRole('button', { name: '重置字体' });
    expect(resetButton).toBeDisabled();

    // All 4 scenes present with both Zh & En pickers by default (zh language)
    for (const label of ['界面字体', '待办字体', '数字字体', 'Zen 专注字体']) {
      expect(screen.getByRole('button', { name: `${label}中文字体` })).toBeVisible();
      expect(screen.getByRole('button', { name: `${label}英文字体` })).toBeVisible();
    }

    // 1. UI scene: choose LXGW WenKai Lite + Inter
    fireEvent.click(screen.getByRole('button', { name: '界面字体中文字体' }));
    const uiZhListbox = screen.getByRole('listbox', { name: '界面字体中文字体' });
    const lxgwOption = within(uiZhListbox).getByRole('option', { name: /霞鹜文楷/ });
    expect(within(lxgwOption).getByText('霞鹜文楷')).toHaveStyle({
      fontFamily: "'LXGW WenKai Lite', 'Kaiti SC', 'KaiTi', serif",
    });
    fireEvent.click(lxgwOption);

    await waitFor(() => {
      const uiVar = document.documentElement.style.getPropertyValue('--font-ui');
      expect(uiVar).toContain("'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', 'LXGW WenKai Lite'");
    });

    fireEvent.click(screen.getByRole('button', { name: '界面字体英文字体' }));
    const uiEnListbox = screen.getByRole('listbox', { name: '界面字体英文字体' });
    const interOption = within(uiEnListbox).getByRole('option', { name: /Inter/ });
    expect(within(interOption).getByText('Inter')).toHaveStyle({
      fontFamily: "'Inter', sans-serif",
    });
    fireEvent.click(interOption);

    // 2. Task scene: choose Lora
    fireEvent.click(screen.getByRole('button', { name: '待办字体英文字体' }));
    fireEvent.click(
      within(screen.getByRole('listbox', { name: '待办字体英文字体' })).getByRole('option', {
        name: /Lora/,
      }),
    );

    // 3. Numeric scene: choose JetBrains Mono
    fireEvent.click(screen.getByRole('button', { name: '数字字体英文字体' }));
    fireEvent.click(
      within(screen.getByRole('listbox', { name: '数字字体英文字体' })).getByRole('option', {
        name: /JetBrains Mono/,
      }),
    );

    // 4. Zen scene: choose Kaiti
    fireEvent.click(screen.getByRole('button', { name: 'Zen 专注字体中文字体' }));
    fireEvent.click(
      within(screen.getByRole('listbox', { name: 'Zen 专注字体中文字体' })).getByRole('option', {
        name: /楷体/,
      }),
    );

    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue('--font-ui')).toContain(
        "'Inter', 'LXGW WenKai Lite'",
      );
      expect(document.documentElement.style.getPropertyValue('--font-task')).toContain("'Lora'");
      expect(document.documentElement.style.getPropertyValue('--font-numeric')).toContain(
        "'JetBrains Mono'",
      );
      expect(document.documentElement.style.getPropertyValue('--font-zen')).toContain("'Kaiti SC'");
    });

    // Live previews reflect each scene's selected stack
    expect(screen.getByTestId('font-preview-ui').style.fontFamily).toContain('Inter');
    expect(screen.getByTestId('font-preview-ui').style.fontFamily).toContain('LXGW WenKai Lite');
    expect(screen.getByTestId('font-preview-numeric').style.fontVariantNumeric).toBe('tabular-nums');

    // Persisted to storage
    const saved = (await settingsApi.getSettings()).data;
    expect(saved?.fontConfig).toEqual({
      ui: { zh: 'lxgw-wenkai', en: 'inter' },
      task: { zh: 'system', en: 'lora' },
      numeric: { zh: 'system', en: 'jetbrains-mono' },
      zen: { zh: 'kaiti', en: 'system' },
    });

    // Reset restores all 4 scenes to system default
    expect(resetButton).toBeEnabled();
    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(useSettingsStore.getState().settings.fontConfig).toEqual(cloneDefaultFontConfig());
      expect(resetButton).toBeDisabled();
    });
  });

  it('switches the settings copy and all four font previews in place from the language selector', async () => {
    function SettingsHarness() {
      const settings = useSettingsStore(state => state.settings);
      const updateSettings = useSettingsStore(state => state.updateSettings);
      return (
        <>
          <GeneralSettingsSection settings={settings} onToggleAutoStart={() => {}} onToggleCapsuleMode={() => {}}
            onLanguageChange={language => void updateSettings({ language })} />
          <AppearanceSettingsSection settings={settings} {...noopActions} />
        </>
      );
    }

    render(<SettingsHarness />);
    const language = screen.getByRole('combobox', { name: '界面语言' });
    expect(language).toHaveValue('system');
    expect(screen.getAllByRole('button', { name: /中文字体$/ })).toHaveLength(4);
    expect(screen.getByTestId('font-preview-ui')).toHaveTextContent('今日专注与设置');

    fireEvent.change(language, { target: { value: 'en-US' } });

    const englishSelector = await screen.findByRole('combobox', { name: 'Language' });
    expect(englishSelector).toBe(language);
    expect(englishSelector).toHaveValue('en-US');
    expect(screen.queryByRole('button', { name: /中文字体|Chinese Font/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: / Font$/ })).toHaveLength(4);
    expect(screen.getByTestId('font-preview-ui')).toHaveTextContent('Navigation & Settings');
    expect(screen.getByTestId('font-preview-zen')).toHaveTextContent('Focus on one thing at a time');
    expect((await settingsApi.getSettings()).data?.language).toBe('en-US');

    fireEvent.change(englishSelector, { target: { value: 'zh-CN' } });
    await screen.findByRole('combobox', { name: '界面语言' });
    expect(screen.getAllByRole('button', { name: /中文字体$/ })).toHaveLength(4);
  });

  it('shows only English font pickers when language is English', () => {
    const onFontConfigChange = vi.fn();
    useSettingsStore.setState({ settings: { ...baseSettings, language: 'en-US' } });
    render(
      <AppearanceSettingsSection
        settings={useSettingsStore.getState().settings}
        {...noopActions}
        onFontConfigChange={onFontConfigChange}
      />,
    );

    for (const label of ['Interface', 'Tasks', 'Numbers', 'Zen Focus']) {
      expect(screen.queryByRole('button', { name: `${label} Chinese Font` })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: `${label} Font` })).toBeVisible();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Interface Font' }));
    fireEvent.click(
      within(screen.getByRole('listbox', { name: 'Interface Font' })).getByRole('option', {
        name: /Inter/,
      }),
    );

    expect(onFontConfigChange).toHaveBeenCalledWith(
      expect.objectContaining({
        ui: { zh: 'system', en: 'inter' },
      }),
    );
  });

  it('maps main and Zen SemiDone wordmarks to --font-ui and separates task, numeric, and zen CSS rules', () => {
    const style = document.createElement('style');
    style.id = 'font-scene-css-test';
    style.textContent = ['ui.css', 'workspace.css', 'zenMode.css', 'macosRefresh.css']
      .map((name) => readFileSync(resolve('src/styles', name), 'utf8'))
      .join('\n');
    document.head.append(style);

    useSettingsStore.setState((state) => ({
      settings: {
        ...state.settings,
        fontConfig: {
          ui: { zh: 'lxgw-wenkai', en: 'inter' },
          task: { zh: 'kaiti', en: 'lora' },
          numeric: { zh: 'system', en: 'jetbrains-mono' },
          zen: { zh: 'rounded', en: 'system-serif' },
        },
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
