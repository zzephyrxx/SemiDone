// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StartupTip from './StartupTip';
import { useSettingsStore } from '../store/settingsStore';

const WELCOME_STORAGE_KEY = 'welcome_shown_8.0.0';

function renderWelcome() {
  render(<StartupTip />);
  act(() => vi.advanceTimersByTime(800));
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'zh-CN', collapseMode: 'expanded', zenMode: { ...state.settings.zenMode!, active: false } } }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('StartupTip welcome dialog', () => {
  it('still presents the welcome when Zen is enabled but its window is not active', () => {
    useSettingsStore.setState(state => ({ settings: { ...state.settings, zenMode: { ...state.settings.zenMode!, enabled: true, active: false } } }));
    renderWelcome();
    expect(screen.getByRole('dialog', { name: '欢迎使用 SemiDone' })).toBeVisible();
  });
  it('presents a user-focused release overview with local data guidance', () => {
    renderWelcome();

    const dialog = screen.getByRole('dialog', { name: '欢迎使用 SemiDone' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.parentElement).toHaveAttribute('data-no-overlay');
    expect(dialog).toHaveClass('liquid-glass-modal-surface');
    expect(dialog.querySelectorAll('.liquid-glass-modal-surface')).toHaveLength(0);
    expect(screen.queryByTestId('welcome-header-curve')).not.toBeInTheDocument();

    expect(screen.getByText('V8.0.0')).toBeVisible();
    expect(screen.queryByText(/2026\.12/)).not.toBeInTheDocument();
    expect(screen.getByText('V8.0.0 更新内容')).toBeVisible();
    expect(screen.queryByText(/5\.0.*主要更新/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '步步轻巧，处处顺手。' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '新增内容' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '体验优化' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '修复与调整' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '待办同步（目前仅局域网）' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '新增子任务功能' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '支持中英双语' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '自定义字体' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '丰富快捷编辑方式' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '设置页视觉减负' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Windows 液态玻璃效果优化' })).toBeVisible();
    expect(screen.getByRole('heading', { name: '顺滑过渡与编辑防误丢' })).toBeVisible();
    expect(screen.getByText('修复逾期判断逻辑')).toBeVisible();
    expect(screen.getByText('移除透明模式')).toBeVisible();
    expect(screen.getByText('优化页面显示细节')).toBeVisible();
    expect(screen.getByText('修复了其他若干已知问题。')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
    expect(dialog.querySelectorAll('.release-features p, .release-intro p, .release-fix-desc')).toHaveLength(0);
    expect(screen.getByRole('button', { name: '开始体验' })).toBeVisible();
  });

  it('updates the release highlights when the language changes', () => {
    renderWelcome();
    act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } })));
    expect(screen.getByText('V8.0.0')).toBeVisible();
    expect(screen.queryByText(/December 2026/)).not.toBeInTheDocument();
    const groups = screen.getByLabelText('Release highlights');
    expect(groups.innerHTML).not.toMatch(/\p{Script=Han}/u);
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
  });

  it('remembers the choice when starting with “本版本不再显示” selected', () => {
    renderWelcome();

    fireEvent.click(screen.getByRole('checkbox', { name: '本版本不再显示' }));
    fireEvent.click(screen.getByRole('button', { name: '开始体验' }));

    expect(localStorage.getItem(WELCOME_STORAGE_KEY)).toBe('true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('allows dismissing from the header without suppressing this version', () => {
    renderWelcome();

    fireEvent.click(screen.getByRole('button', { name: '关闭欢迎弹窗' }));

    expect(localStorage.getItem(WELCOME_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stays hidden when this version was already suppressed', () => {
    localStorage.setItem(WELCOME_STORAGE_KEY, 'true');
    renderWelcome();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows 8.0.0 even when previous versions were suppressed', () => {
    localStorage.setItem('welcome_shown_5.2.0', 'true');
    localStorage.setItem('welcome_shown_6.0', 'true');
    localStorage.setItem('welcome_shown_6.1.0', 'true');
    localStorage.setItem('welcome_shown_7.0.0', 'true');
    renderWelcome();

    expect(screen.getByRole('dialog', { name: '欢迎使用 SemiDone' })).toBeVisible();
  });
});
