// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../../types';
import type { UpdateCheckResult } from '../../services/githubUpdateService';
import { useUpdateStore } from '../../store/updateStore';
import AboutSettingsSection, { HIDE_MORE_CONTENT_VERSION_KEY } from './AboutSettingsSection';
import GeneralSettingsSection from './GeneralSettingsSection';
import AppearanceSettingsSection from './AppearanceSettingsSection';
import DataSettingsSection from './DataSettingsSection';
import Other from '../../pages/Other';
import { useSettingsStore } from '../../store/settingsStore';

beforeEach(() => {
  localStorage.clear();
  useUpdateStore.getState().reset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settings: Settings = {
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
  autoStart: false,
  usageTrackingEnabled: true,
};

const currentResult: UpdateCheckResult = {
  status: 'current',
  currentVersion: '5.0.0',
  latestVersion: '5.0.0',
  releaseName: 'SemiDone 5.0.0',
  notes: '',
  releaseUrl: 'https://github.com/zzephyrxx/SemiDone/releases/tag/SemiDone-v5.0.0',
  publishedAt: '2026-07-17T08:00:00Z',
};

describe('settings page sections', () => {
  it.each([
    ['zh-CN', '设置分组', ['外观', '通用', 'Zen', '数据', '关于'],
      ['外观与字体', '通用与交互', 'Zen 模式', '数据与同步', '关于']],
    ['en-US', 'Settings sections', ['Appearance', 'General', 'Zen', 'Data', 'About'],
      ['Appearance & Typography', 'General & Interaction', 'Zen Mode', 'Data & Sync', 'About']],
  ] as const)('orders all five settings groups and anchors in %s', (language, navLabel, labels, groups) => {
    const original = useSettingsStore.getState().settings;
    useSettingsStore.setState({ settings: { ...original, language } });
    try {
      const { container } = render(<Other />);
      const indexNav = screen.getByRole('navigation', { name: navLabel });
      const indexButtons = within(indexNav).getAllByRole('button');
      const sections = Array.from(container.querySelectorAll<HTMLElement>('.settings-sections > div'));
      expect(indexButtons.map(button => button.textContent?.trim())).toEqual(labels);
      expect(sections.map(section => section.id)).toEqual(
        ['appearance', 'general', 'zen', 'data', 'about'].map(section => `settings-${section}`),
      );
      expect(indexNav.querySelector('[data-animated-icon="palette"]')).toBeInTheDocument();
      sections.forEach((section, index) => {
        expect(within(section).getByRole('region', { name: groups[index] })).toBeVisible();
        const scrollIntoView = vi.fn();
        Object.defineProperty(section, 'scrollIntoView', { value: scrollIntoView });
        fireEvent.click(indexButtons[index]);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
      });
    } finally {
      cleanup();
      useSettingsStore.setState({ settings: original });
    }
  });

  it('shows general and interaction controls including independent floating ball animation', () => {
    const onCloseToTrayChange = vi.fn();
    const onToggleAutoStart = vi.fn();
    const onFloatingBallAnimationChange = vi.fn();
    render(
      <GeneralSettingsSection
        settings={{ ...settings, useCapsuleMode: true, animationsEnabled: false }}
        onToggleAutoStart={onToggleAutoStart}
        onToggleCapsuleMode={vi.fn()}
        onCloseToTrayChange={onCloseToTrayChange}
        onFloatingBallAnimationChange={onFloatingBallAnimationChange}
      />,
    );
    const section = screen.getByRole('region', { name: '通用与交互' });
    expect(within(section).getByText('语言')).toBeVisible();
    expect(within(section).getByText('动画效果')).toBeVisible();
    expect(within(section).queryByText('选择界面显示语言，即时生效')).not.toBeInTheDocument();
    expect(within(section).queryByText('开机自动运行')).not.toBeInTheDocument();
    expect(within(section).queryByText('关闭时隐藏到托盘')).not.toBeInTheDocument();
    expect(within(section).queryByText('折叠为悬浮球')).not.toBeInTheDocument();
    expect(within(section).queryByText('任务完成、导航与图标动效')).not.toBeInTheDocument();
    const closeToggle = within(section).getByRole('switch', { name: '关闭到托盘' });
    expect(closeToggle).toBeChecked();
    fireEvent.click(closeToggle);
    expect(onCloseToTrayChange).toHaveBeenCalledWith(false);

    fireEvent.click(within(section).getByRole('switch', { name: '开机自启动' }));
    expect(onToggleAutoStart).toHaveBeenCalledOnce();

    const ballAnimBtn = within(section).getByRole('button', { name: '悬浮球动效' });
    expect(ballAnimBtn).not.toBeDisabled();
    expect(within(section).queryByText(/动效需开启界面动效/)).not.toBeInTheDocument();
    fireEvent.click(ballAnimBtn);
    expect(onFloatingBallAnimationChange).toHaveBeenCalledWith(false);
  });

  it('keeps appearance and font actions controlled by the page', () => {
    const onThemeChange = vi.fn();
    const onLiquidGlassChange = vi.fn();
    render(
      <AppearanceSettingsSection
        settings={settings}
        onThemeChange={onThemeChange}
        onLiquidGlassChange={onLiquidGlassChange}
      />,
    );

    const section = screen.getByRole('region', { name: '外观与字体' });
    expect(within(section).queryByText('点缀按钮与进度，保留主题本色')).not.toBeInTheDocument();
    expect(within(section).queryByText('用于导航、弹窗与统计图表')).not.toBeInTheDocument();
    expect(within(section).getByText('柔和磨砂，清晰克制')).toBeVisible();
    expect(within(section).getByRole('button', { name: /深色/ })).toBeVisible();
    expect(within(section).queryByRole('switch', { name: '透明模式' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('switch', { name: /开机自启动/ })).not.toBeInTheDocument();

    const glassSwitch = within(section).getByRole('switch', { name: '液态玻璃' });
    expect(glassSwitch).toBeChecked();
    expect(glassSwitch).toHaveClass('bg-cyan-600', 'dark:bg-cyan-500');

    expect(within(section).getByRole('group', { name: '液态玻璃预设' })).toBeVisible();
    expect(within(section).queryByRole('slider', { name: '模糊程度' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /深色/ }));
    fireEvent.click(screen.getByRole('button', { name: /极致/ }));
    fireEvent.click(glassSwitch);
    expect(onThemeChange).toHaveBeenCalledWith('dark');
    expect(onLiquidGlassChange).toHaveBeenCalledWith({
      enabled: true,
      preset: 'extreme',
      blur: 4,
      refraction: 0,
      strength: 0,
      rimWidth: 0.5,
      magnify: 0.07,
      dispersion: true,
    });
    expect(onLiquidGlassChange).toHaveBeenCalledWith({ enabled: false });
  });

  it('hides liquid-glass parameters until the feature is enabled', () => {
    render(
      <AppearanceSettingsSection
        settings={{
          ...settings,
          liquidGlass: {
            ...settings.liquidGlass,
            enabled: false,
          },
        }}
        onThemeChange={vi.fn()}
        onLiquidGlassChange={vi.fn()}
      />,
    );

    const section = screen.getByRole('region', { name: '外观与字体' });
    expect(within(section).getByRole('switch', { name: '液态玻璃' })).not.toBeChecked();
    expect(within(section).queryByText('液态玻璃配置')).not.toBeInTheDocument();
    expect(within(section).queryByTestId('liquid-glass-controls')).not.toBeInTheDocument();
    expect(within(section).queryByRole('slider', { name: '模糊程度' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('slider', { name: '扭曲强度' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('switch', { name: '色散效果' })).not.toBeInTheDocument();
  });

  it('keeps data actions, usage tracking switch, and interactive LAN sync controls visible', () => {
    const onOpenDirectory = vi.fn();
    const onChangeDirectory = vi.fn();
    const onExport = vi.fn();
    const onClear = vi.fn();
    const onUsageTrackingChange = vi.fn();
    const onSyncEnabledChange = vi.fn();
    const onOpenSyncConfig = vi.fn();
    const { rerender } = render(
      <DataSettingsSection
        dataDir="C:/SemiDone/SemiDoneData"
        usageTrackingEnabled
        onUsageTrackingChange={onUsageTrackingChange}
        syncEnabled={false}
        onSyncEnabledChange={onSyncEnabledChange}
        onOpenSyncConfig={onOpenSyncConfig}
        onOpenDirectory={onOpenDirectory}
        onChangeDirectory={onChangeDirectory}
        onExport={onExport}
        onClear={onClear}
      />,
    );

    const section = screen.getByRole('region', { name: '数据与同步' });
    expect(within(section).queryByText('C:/SemiDone/SemiDoneData')).not.toBeInTheDocument();
    expect(within(section).queryByText(/记录使用时长并展示统计图表/)).not.toBeInTheDocument();
    expect(within(section).queryByText(/局域网多端同步功能规划中/)).not.toBeInTheDocument();
    expect(within(section).queryByText(/导出待办记录为 Markdown 格式/)).not.toBeInTheDocument();
    expect(within(section).queryByText(/清除应用数据和缓存/)).not.toBeInTheDocument();
    expect(within(section).getByRole('button', { name: '打开数据目录' }))
      .toHaveAttribute('title', expect.stringContaining('C:/SemiDone/SemiDoneData'));

    const usageSwitch = within(section).getByRole('switch', { name: '使用统计' });
    expect(usageSwitch).toBeChecked();
    fireEvent.click(usageSwitch);
    expect(onUsageTrackingChange).toHaveBeenCalledWith(false);

    const syncSwitch = within(section).getByRole('switch', { name: '同步' });
    expect(syncSwitch).not.toBeDisabled();
    expect(syncSwitch).not.toBeChecked();
    expect(within(section).getByText('同步')).toBeVisible();
    expect(within(section).queryByText('敬请期待')).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: '配置' })).not.toBeInTheDocument();
    fireEvent.click(syncSwitch);
    expect(onSyncEnabledChange).toHaveBeenCalledWith(true);

    rerender(
      <DataSettingsSection
        dataDir="C:/SemiDone/SemiDoneData"
        usageTrackingEnabled
        onUsageTrackingChange={onUsageTrackingChange}
        syncEnabled
        onSyncEnabledChange={onSyncEnabledChange}
        onOpenSyncConfig={onOpenSyncConfig}
        onOpenDirectory={onOpenDirectory}
        onChangeDirectory={onChangeDirectory}
        onExport={onExport}
        onClear={onClear}
      />,
    );
    const configBtn = within(section).getByRole('button', { name: '配置' });
    expect(configBtn).toBeVisible();
    fireEvent.click(configBtn);
    expect(onOpenSyncConfig).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: '打开数据目录' }));
    fireEvent.click(screen.getByRole('button', { name: '更改' }));
    fireEvent.click(screen.getByRole('button', { name: '导出' }));
    fireEvent.click(screen.getByRole('button', { name: '清除数据' }));

    const macosRefreshCss = readFileSync(resolve('src/styles/macosRefresh.css'), 'utf8');
    const workspaceCss = readFileSync(resolve('src/styles/workspace.css'), 'utf8');
    expect(macosRefreshCss).toMatch(/\.zen-config-disclosure\s*\{[^}]*border-radius:\s*14px;[^}]*overflow:\s*hidden;/);
    expect(workspaceCss).toContain('--workspace-scrollbar-width: 6px;');
    expect(workspaceCss).toMatch(/\.workspace-content\s*\{[^}]*overflow-y:\s*scroll;/);
    expect(workspaceCss).toMatch(/\.workspace-page,\s*\.home-page-content\s*\{[^}]*calc\(var\(--page-inset-inline\) - var\(--workspace-scrollbar-width\)\)/);
    expect(workspaceCss).toContain('.home-task-row { padding: 0 0 4px 0; }');

    expect(onOpenDirectory).toHaveBeenCalledOnce();
    expect(onChangeDirectory).toHaveBeenCalledOnce();
    expect(onExport).toHaveBeenCalledOnce();
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('shows the available update as a clickable capsule in the current-version row', async () => {
    const availableResult: UpdateCheckResult = {
      status: 'available',
      currentVersion: '5.0.0',
      latestVersion: '5.1.0',
      releaseName: 'SemiDone 5.1.0',
      notes: '',
      releaseUrl: 'https://github.com/zzephyrxx/SemiDone/releases/tag/SemiDone-v5.1.0',
      publishedAt: '2026-07-17T08:00:00Z',
    };
    const openRelease = vi.fn().mockResolvedValue(undefined);
    render(
      <AboutSettingsSection
        appVersion="5.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(availableResult)}
        openRelease={openRelease}
      />,
    );

    expect(screen.getByText('5.0.0')).toBeVisible();
    const updateCapsule = await screen.findByRole('button', { name: /发现新版本 5\.1\.0/ });
    fireEvent.click(updateCapsule);
    await waitFor(() => expect(openRelease).toHaveBeenCalledWith(availableResult.releaseUrl));
    expect(screen.queryByRole('heading', { name: '软件更新' })).not.toBeInTheDocument();
  });

  it('shows the current-version status when no update is available', async () => {
    render(
      <AboutSettingsSection
        appVersion="5.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );

    expect(await screen.findByText('已是最新')).toBeVisible();
  });

  it('shows both platform QR codes in More Highlights and allows dismissing until the next version', () => {
    const { rerender } = render(
      <AboutSettingsSection
        appVersion="7.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );

    expect(screen.queryByRole('button', { name: '公众号' })).not.toBeInTheDocument();
    expect(screen.getByAltText('公众号二维码')).toBeVisible();
    expect(screen.getByRole('region', { name: '更多精彩' })).toBeVisible();
    expect(screen.getByAltText('小红书二维码')).toHaveAttribute('src', '/xhs.jpg');
    expect(screen.getByAltText('公众号')).toHaveAttribute('src', '/gzhLogo.png');
    expect(screen.getByAltText('小红书')).toHaveAttribute('src', '/xhs.png');
    expect(screen.getByText('多魚的知识')).toBeVisible();
    expect(screen.getByText('Zephyrxx')).toBeVisible();

    // Open confirm dialog and cancel -> stays visible
    fireEvent.click(screen.getByRole('button', { name: '关闭更多精彩' }));
    const dialog = screen.getByRole('alertdialog', { name: '关闭「更多精彩」' });
    expect(within(dialog).getByText(/v7\.0\.0/)).toBeVisible();
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(screen.getByRole('region', { name: '更多精彩' })).toBeVisible();

    // Open confirm dialog and confirm -> hidden for current version and persisted
    fireEvent.click(screen.getByRole('button', { name: '关闭更多精彩' }));
    fireEvent.click(screen.getByRole('button', { name: '确认关闭' }));
    expect(screen.queryByRole('region', { name: '更多精彩' })).not.toBeInTheDocument();
    expect(localStorage.getItem(HIDE_MORE_CONTENT_VERSION_KEY)).toBe('7.0.0');

    // Upgrading to a new version automatically restores the card
    rerender(
      <AboutSettingsSection
        appVersion="7.1.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );
    expect(screen.getByRole('region', { name: '更多精彩' })).toBeVisible();
  });

  it('updates privacy policy text to reference official website and removes the contact sentence', () => {
    render(
      <AboutSettingsSection
        appVersion="7.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '隐私政策' }));
    const dialog = screen.getByRole('dialog', { name: '隐私政策' });
    expect(within(dialog).getByText(/主动打开官网或其他外部页面后/)).toBeVisible();
    expect(within(dialog).queryByText(/作者博客/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/如需联系开发者/)).not.toBeInTheDocument();
  });

  it('opens the donation QR code from the author row and closes it accessibly', () => {
    render(
      <AboutSettingsSection
        appVersion="5.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );

    const donationButton = screen.getByRole('button', { name: '打赏' });
    expect(donationButton).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(donationButton);

    const dialog = screen.getByRole('dialog', { name: '微信扫码打赏' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.parentElement).not.toHaveClass('bg-[#061421]/25');
    expect(screen.getByAltText('微信打赏码')).toHaveAttribute('src', '/wxzs.png');
    const donationQr = screen.getByAltText('微信打赏码');
    expect(donationQr).toHaveClass(
      'h-[166px]',
      'w-[166px]',
      'rounded-full',
      'object-cover',
    );
    expect(donationQr).not.toHaveClass('liquid-glass-donation-trigger');
    expect(donationQr.closest('.donation-qr-shell')).toBeNull();
    expect(donationQr).not.toHaveAttribute('style');
    expect(
      screen.getByText('您的每一份认可都是我持续打磨与更新的动力'),
    ).toBeVisible();
    expect(dialog.querySelector('.ui-surface--dialog')).toHaveAttribute('data-glass-renderer', 'rdev');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '微信扫码打赏' })).not.toBeInTheDocument();
  });

  it('shows the current update date and privacy policy updated date', () => {
    render(
      <AboutSettingsSection
        appVersion="8.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );
    expect(screen.getByText('8.0.0')).toBeVisible();
    expect(screen.getByText('2026.12')).toBeVisible();
    expect(screen.queryByRole('button', { name: '打开彩蛋' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '隐私政策' }));
    const privacyDialog = screen.getByRole('dialog', { name: '隐私政策' });
    expect(within(privacyDialog).getByText('2026年12月5日')).toBeVisible();
  });

  it('drags the donation dialog by its title and keeps it inside the app viewport', async () => {
    render(
      <AboutSettingsSection
        appVersion="5.0.0"
        checkForUpdate={vi.fn().mockResolvedValue(currentResult)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打赏' }));
    const dialog = screen.getByRole('dialog', { name: '微信扫码打赏' });
    const dragHandle = screen.getByTestId('donation-dialog-drag-handle');
    Object.defineProperty(dialog, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        x: 352,
        y: 184,
        width: 320,
        height: 400,
        top: 184,
        right: 672,
        bottom: 584,
        left: 352,
        toJSON: () => ({}),
      }),
    });

    fireEvent.pointerDown(dragHandle, {
      button: 0,
      pointerId: 7,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerMove(dragHandle, {
      pointerId: 7,
      clientX: 260,
      clientY: 240,
    });
    await waitFor(() => expect(dialog.style.translate).toBe('60px 40px'));

    fireEvent.pointerMove(dragHandle, {
      pointerId: 7,
      clientX: 2000,
      clientY: 2000,
    });
    await waitFor(() => expect(dialog.style.translate).toBe('344px 176px'));
    fireEvent.pointerUp(dragHandle, { pointerId: 7 });
  });
});
