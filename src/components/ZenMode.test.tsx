// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/tauri';
import { useSettingsStore } from '../store/settingsStore';
import { useTaskStore } from '../store/taskStore';
import type { Task } from '../types';
import { DEFAULT_ZEN_MODE_SETTINGS } from '../utils/zenModeSettings';
import ZenMode from './ZenMode';
import { normalizeGlassPresetSettings } from '../utils/liquidGlassSettings';
import * as nativeZen from './useNativeZenPanel';

vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => false }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const pending: Task = {
  id: 'pending', title: '整理实验结果', completed: false, priority: 'high',
  createdAt: '2026-10-20T08:00:00Z', updatedAt: '2026-10-20T08:00:00Z',
  description: '不应在Zen 列表显示的详细描述',
};

beforeEach(async () => {
  localStorage.clear();
  await api.settings.updateSettings(useSettingsStore.getState().settings);
  useSettingsStore.setState((state) => ({ settings: {
    ...state.settings, language: 'zh-CN', theme: 'dark', animationsEnabled: true, zenMode: { ...DEFAULT_ZEN_MODE_SETTINGS, enabled: true, active: true },
  } }));
  useTaskStore.setState({
    tasks: [], filter: 'completed', searchQuery: '不匹配的搜索', loading: false,
    sortConfig: { field: 'createdAt', order: 'desc' },
  });
  localStorage.setItem('windows-todo-tasks', JSON.stringify([
    pending, { ...pending, id: 'done', title: '已完成的工作', completed: true },
  ]));
});
afterEach(() => { cleanup(); document.getElementById('zen-typography-styles')?.remove(); document.getElementById('zen-panel-material-css')?.remove(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Zen mode', () => {
  it('switches the native Zen panel to the shared subtask popover and restores it after Escape', async () => {
    const panel = vi.spyOn(nativeZen, 'useNativeZenPanel');
    localStorage.setItem('windows-todo-tasks', JSON.stringify([{
      ...pending,
      subtasks: [{ id: 'check', title: '核对图表', completed: false, order: 0 }],
    }]));
    render(<ZenMode onClose={vi.fn()} />);
    await screen.findByRole('button', { name: /0\/1/ });
    const [state, paused, onAction] = panel.mock.lastCall!;
    expect(paused).toBe(false);
    expect(state.tasks[0].subtasks).toMatchObject({ caption: '0/1' });

    act(() => onAction({ action: 'subtasks', taskId: pending.id }));
    const subtask = screen.getByRole('checkbox', { name: '完成子任务：核对图表' });
    expect(panel.mock.lastCall?.[1]).toBe(true);
    fireEvent.keyDown(subtask, { key: 'Escape' });
    expect(panel.mock.lastCall?.[1]).toBe(false);
    expect(useSettingsStore.getState().settings.zenMode?.active).toBe(true);
  });

  it('hot-switches the toolbar, recurring marker, subtask capsule, and empty state to English', async () => {
    localStorage.setItem('windows-todo-tasks', JSON.stringify([{
      ...pending, title: 'Review results', recurrence: { type: 'day', interval: 1 },
      subtasks: [{ id: 'check', title: 'Check the chart', completed: true, order: 0 }],
    }]));
    const view = render(<ZenMode onClose={vi.fn()} />);
    await screen.findByText('Review results');
    act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, language: 'en-US' } })));
    expect(screen.getByText('SemiDone')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Return to full mode' })).toHaveAttribute('title', 'Exit Zen Mode (Esc)');
    expect(screen.getByRole('checkbox', { name: 'Complete: Review results' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Recurring task' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Subtasks 1/1' })).toHaveAttribute('title', 'Subtasks completed: 1/1');
    expect(view.container.innerHTML).not.toMatch(/\p{Script=Han}/u);
    act(() => useTaskStore.setState({ tasks: [] }));
    expect(screen.getByText('No pending tasks')).toBeVisible();
  });
  it('orders by creation newest first independently of full-mode sorting and marks recurring titles', async () => {
    useTaskStore.setState({ sortConfig: { field: 'priority', order: 'asc' } });
    localStorage.setItem('windows-todo-tasks', JSON.stringify([
      { ...pending, id: 'older', title: '较早创建', isPinned: true, createdAt: '2026-01-01T00:00:00Z' },
      { ...pending, id: 'newer', title: '最新周期待办', createdAt: '2026-02-01T00:00:00Z', dueDate: '2099-11-04', recurrence: { type: 'day', interval: 1 } },
    ]));
    render(<ZenMode onClose={vi.fn()} />);
    await screen.findByText('最新周期待办');
    expect(screen.getAllByRole('checkbox').map(input => input.getAttribute('aria-label'))).toEqual(['完成：最新周期待办', '完成：较早创建']);
    expect(screen.getByRole('img', { name: '周期待办' }).closest('li')).toContainElement(screen.getByText('最新周期待办'));
    expect(useTaskStore.getState().sortConfig).toEqual({ field: 'priority', order: 'asc' });
  });
  it('removes the completed recurring occurrence and shows its pending successor with a cycle marker', async () => {
    localStorage.setItem('windows-todo-tasks', JSON.stringify([{ ...pending, dueDate: '2099-11-04', recurrence: { type: 'day', interval: 1 } }]));
    const view = render(<ZenMode onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: `完成：${pending.title}` }));
    await waitFor(() => expect(view.container.querySelector('.is-exiting')).toBeInTheDocument());
    await waitFor(() => expect(view.container.querySelector('.is-exiting')).not.toBeInTheDocument());
    expect(screen.getAllByText(pending.title)).toHaveLength(1);
    expect(screen.getByRole('img', { name: '周期待办' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: `完成：${pending.title}` })).not.toBeChecked();
    const saved = (await api.tasks.getTasks()).data!;
    expect(saved.filter(task => task.completed)).toHaveLength(1);
    expect(saved.filter(task => !task.completed && task.recurrence)).toHaveLength(1);
  });
  it('keeps its configuration panel solid across glass settings while preserving the transparent task window', async () => {
    const css = document.createElement('style'); css.id = 'zen-panel-material-css';
    css.textContent = ['zenMode.css', 'workspace.css', 'ui.css', 'liquidGlassSurfaces.css'].map(file => readFileSync(resolve('src/styles', file), 'utf8')).join('\n');
    document.head.append(css);
    const view = render(<ZenMode onClose={vi.fn()} />);
    await screen.findByText(pending.title);
    const windowStyle = view.container.querySelector<HTMLElement>('.zen-mode')!.style.cssText;
    fireEvent.click(screen.getByRole('button', { name: 'Zen 模式配置' }));
    const panel = screen.getByRole('region', { name: 'Zen 模式配置' });
    const font = screen.getByRole('spinbutton', { name: '字体大小' });
    for (const preset of ['standard', 'extreme'] as const) {
      for (const enabled of [true, false, true]) {
        act(() => useSettingsStore.setState(state => ({ settings: { ...state.settings, liquidGlass: normalizeGlassPresetSettings({ preset, enabled }) } })));
        expect(panel).toHaveAttribute('data-material', 'solid');
        expect(panel).not.toHaveAttribute('data-glass-renderer');
        expect(panel.querySelector('.rdev-glass-layer')).not.toBeInTheDocument();
        expect(getComputedStyle(panel).getPropertyValue('backdrop-filter')).toBe('none');
        expect(getComputedStyle(panel).position).toBe('absolute');
        expect(getComputedStyle(panel).overflow).toBe('hidden');
        expect(getComputedStyle(panel.querySelector('.zen-appearance-scroll')!).overflowY).toBe('auto');
        expect(screen.getByRole('spinbutton', { name: '字体大小' })).toBe(font);
        expect(view.container.querySelector<HTMLElement>('.zen-mode')!.style.cssText).toBe(windowStyle);
        expect(screen.getByText(pending.title)).toBeVisible();
      }
    }
    fireEvent.click(screen.getByRole('button', { name: '收起配置' }));
    expect(screen.getByRole('button', { name: 'Zen 模式配置' })).toHaveFocus();
  });
  it('expands a long final-row popover inside the Zen scroller and closes on outside click or window blur', async () => {
    useSettingsStore.setState(state => ({ settings: {
      ...state.settings, liquidGlass: normalizeGlassPresetSettings({ preset: 'extreme', enabled: true }),
    } }));
    localStorage.setItem('windows-todo-tasks', JSON.stringify([
      pending,
      {
        ...pending, id: 'last', title: '最后一项', createdAt: '2026-10-19T08:00:00Z',
        subtasks: Array.from({ length: 20 }, (_, order) => ({
          id: String(order), title: `子步骤 ${order + 1}`, order, completed: false,
        })),
      },
    ]));
    const css = document.createElement('style'); css.id = 'zen-panel-material-css';
    css.textContent = ['zenMode.css', 'ui.css', 'liquidGlassSurfaces.css'].map(file => readFileSync(resolve('src/styles', file), 'utf8')).join('\n');
    document.head.append(css);
    render(<ZenMode onClose={vi.fn()} />);
    const pill = await screen.findByRole('button', { name: /0\/20/ });
    const list = screen.getByRole('main');
    fireEvent.click(pill);
    const dialog = screen.getByRole('dialog', { name: '最后一项 子任务' });
    const surface = dialog.querySelector('.ui-surface')!;
    expect(list).not.toContainElement(dialog);
    expect(pill.closest('li')).not.toContainElement(dialog);
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(surface).toHaveAttribute('data-material', 'solid');
    expect(dialog.querySelector('.rdev-glass-layer')).not.toBeInTheDocument();
    expect(getComputedStyle(surface).getPropertyValue('backdrop-filter')).toBe('none');
    expect(getComputedStyle(dialog).position).toBe('fixed');
    const subtaskList = within(dialog).getByRole('list');
    expect(subtaskList).toHaveClass('max-h-60');
    expect(subtaskList).toHaveClass('overflow-y-auto');
    fireEvent.scroll(subtaskList, { target: { scrollTop: 200 } });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('子步骤 20')).toBeVisible();
    fireEvent.click(within(dialog).getByText('子步骤 20'));
    expect(within(dialog).getByRole('checkbox', { name: '完成子任务：子步骤 20' })).not.toBeChecked();

    fireEvent.click(dialog.parentElement!);
    expect(dialog).not.toBeInTheDocument();
    fireEvent.click(pill);
    expect(screen.getByRole('dialog', { name: '最后一项 子任务' })).toBeInTheDocument();
    fireEvent.scroll(list, { target: { scrollTop: 120 } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(pill);
    fireEvent(window, new Event('blur'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pill).toHaveAttribute('aria-expanded', 'false');
  });
  it('shows all pending titles independently of full-mode filters and persists completion', async () => {
    render(<ZenMode onClose={vi.fn()} />);
    const checkbox = await screen.findByRole('checkbox', { name: '完成：整理实验结果' });
    expect(screen.queryByText('已完成的工作')).not.toBeInTheDocument();
    expect(screen.queryByText(pending.description!)).not.toBeInTheDocument();
    fireEvent.click(checkbox);
    await waitFor(() => expect(checkbox.closest('li')).toHaveClass('is-exiting'));
    expect(screen.getByText(pending.title)).toBeVisible();
    fireEvent.animationEnd(checkbox.closest('li')!);
    expect(await screen.findByText('没有未完成的待办', {}, { timeout: 2200 })).toBeVisible();
    expect((await api.tasks.getTasks()).data?.find((task) => task.id === pending.id)?.completed).toBe(true);
    expect(useTaskStore.getState().celebration.show).toBe(false);
    expect(useTaskStore.getState()).toMatchObject({ filter: 'completed', searchQuery: '不匹配的搜索' });
  });

  it('keeps the task visible and allows retry when completion cannot be saved', async () => {
    vi.spyOn(api.tasks, 'updateTask').mockResolvedValue({ success: false, error: '写入失败' });
    render(<ZenMode onClose={vi.fn()} />);
    const checkbox = await screen.findByRole('checkbox', { name: '完成：整理实验结果' });
    fireEvent.click(checkbox);
    await waitFor(() => expect(checkbox).not.toBeDisabled());
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText(pending.title)).toBeVisible();
  });

  it('keeps the completed row visible long enough to see the strike and flight', async () => {
    render(<ZenMode onClose={vi.fn()} />);
    const checkbox = await screen.findByRole('checkbox', { name: '完成：整理实验结果' });
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(checkbox); });
    expect(checkbox).toHaveAttribute('aria-busy', 'true');
    expect(checkbox.closest('li')).not.toHaveClass('is-exiting');
    expect(screen.queryByText('保存中…')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(162));
    expect(checkbox).not.toBeChecked();
    act(() => vi.advanceTimersByTime(1));
    expect(checkbox).toBeChecked();
    expect(screen.getByText('任务已完成')).toBeInTheDocument();
    expect(checkbox.closest('li')).toHaveClass('is-exiting');
    act(() => vi.advanceTimersByTime(250));
    expect(screen.getByText(pending.title)).toBeVisible();
    fireEvent.animationEnd(screen.getByText(pending.title));
    expect(screen.getByText(pending.title)).toBeVisible();
    act(() => vi.advanceTimersByTime(189));
    expect(screen.queryByText(pending.title)).not.toBeInTheDocument();
    expect(screen.getByText('没有未完成的待办')).toBeVisible();
  });

  it('also leaves a visible completion pause when interface animation is disabled', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    useSettingsStore.setState(state => ({ settings: { ...state.settings, animationsEnabled: false } }));
    render(<ZenMode onClose={vi.fn()} />);
    const checkbox = await screen.findByRole('checkbox', { name: '完成：整理实验结果' });
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(checkbox); });
    act(() => vi.advanceTimersByTime(163));
    act(() => vi.advanceTimersByTime(175));
    expect(screen.getByText(pending.title)).toBeVisible();
    act(() => vi.advanceTimersByTime(139));
    expect(screen.queryByText(pending.title)).not.toBeInTheDocument();
  });

  it('prevents duplicate completion while saving', async () => {
    let resolveSave!: (value: Awaited<ReturnType<typeof api.tasks.updateTask>>) => void;
    vi.spyOn(api.tasks, 'updateTask').mockImplementation(() => new Promise((resolve) => { resolveSave = resolve; }));
    render(<ZenMode onClose={vi.fn()} />);
    const checkbox = await screen.findByRole('checkbox', { name: '完成：整理实验结果' });
    vi.useFakeTimers();
    fireEvent.click(checkbox);
    fireEvent.click(checkbox);
    expect(api.tasks.updateTask).toHaveBeenCalledOnce();
    expect(checkbox).toBeDisabled();
    act(() => vi.advanceTimersByTime(326));
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveAttribute('aria-busy', 'true');
    await act(async () => { resolveSave({ success: true, data: { ...pending, completed: true } }); });
    act(() => vi.advanceTimersByTime(162));
    expect(checkbox).not.toBeChecked();
    act(() => vi.advanceTimersByTime(1));
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveAttribute('aria-busy', 'false');
  });

  it('applies and saves appearance, then returns without changing the full-mode theme', async () => {
    render(<ZenMode onClose={vi.fn()} />);
    await screen.findByText(pending.title);
    fireEvent.click(screen.getByRole('button', { name: 'Zen 模式配置' }));
    fireEvent.click(screen.getByRole('button', { name: '文字颜色' }));
    fireEvent.change(screen.getByRole('textbox', { name: '文字颜色色值' }), { target: { value: '#aabbcc' } });
    expect(screen.getByRole('region', { name: '文字颜色调色盘' })).toBeVisible();
    fireEvent.keyDown(screen.getByRole('textbox', { name: '文字颜色色值' }), { key: 'Escape' });
    expect(screen.queryByRole('region', { name: '文字颜色调色盘' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Zen 模式配置' })).toBeVisible();
    expect(screen.getByRole('button', { name: '文字颜色' })).toHaveFocus();
    expect(screen.getByRole('spinbutton', { name: '面板透明度' })).toHaveAttribute('aria-valuenow', '35');
    expect(screen.getByRole('spinbutton', { name: '行底色透明度' })).toHaveAttribute('aria-valuenow', '92');
    fireEvent.keyDown(screen.getByRole('spinbutton', { name: '面板透明度' }), { key: 'End' });
    fireEvent.keyDown(screen.getByRole('spinbutton', { name: '行底色透明度' }), { key: 'Home' });
    await waitFor(async () => expect((await api.settings.getSettings()).data?.zenMode).toMatchObject({
      textColor: '#aabbcc', backgroundOpacity: 0, rowOpacity: 100, enabled: true,
    }));
    expect(document.querySelector('.zen-mode')).toHaveStyle('--zen-text: #aabbcc');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Zen 模式配置' })).not.toBeInTheDocument();
    expect(useSettingsStore.getState().settings.zenMode?.enabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '返回完整模式' }));
    await waitFor(() => expect(useSettingsStore.getState().settings.zenMode?.active).toBe(false));
    expect(useSettingsStore.getState().settings.zenMode?.enabled).toBe(true);
    expect(useSettingsStore.getState().settings.theme).toBe('dark');
    expect((await api.settings.getSettings()).data?.zenMode?.textColor).toBe('#aabbcc');
  });

  it('does not complete a task when its title or row background is clicked', async () => {
    const save = vi.spyOn(api.tasks, 'updateTask');
    render(<ZenMode onClose={vi.fn()} />);
    const title = await screen.findByText(pending.title);
    fireEvent.click(title);
    fireEvent.click(title.closest('li')!);
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: '完成：整理实验结果' })).not.toBeChecked();
  });

  it('persists the font size and applies it without changing the row background opacity', async () => {
    const style = document.createElement('style'); style.id = 'zen-typography-styles';
    style.textContent = ['zenMode.css', 'workspace.css', 'ui.css'].map(name => readFileSync(resolve('src/styles', name), 'utf8')).join('\n');
    document.head.append(style);
    render(<ZenMode onClose={vi.fn()} />);
    await screen.findByText(pending.title);
    expect(screen.getByText('SemiDone')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Zen 模式配置' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zen 模式配置' }));
    const font = screen.getByRole('spinbutton', { name: '字体大小' });
    expect(font).toHaveAttribute('aria-valuemin', '12');
    expect(font).toHaveAttribute('aria-valuemax', '28');
    fireEvent.keyDown(font, { key: 'PageUp' });
    fireEvent.keyDown(font, { key: 'ArrowDown' });
    await waitFor(async () => expect((await api.settings.getSettings()).data?.zenMode?.fontSize).toBe(24));
    expect(document.querySelector('.zen-mode')).toHaveStyle('--zen-font-size: 24px');
    const actual = document.querySelector('.zen-task-list .zen-task-title')!;
    const preview = document.querySelector('.zen-preview .zen-task-title')!;
    for (const property of ['fontSize', 'lineHeight', 'fontFamily'] as const) {
      expect(getComputedStyle(preview)[property]).toBe(getComputedStyle(actual)[property]);
    }
    expect(document.querySelector('.zen-preview .zen-task-toggle svg rect')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '重置' }));
    await waitFor(() => expect(useSettingsStore.getState().settings.zenMode)
      .toMatchObject({ active: true, enabled: true, fontSize: 15, rowOpacity: 8 }));
  });

  it('opens subtask popover from enlarged Zen subtask pill without extra icon, reorders on toggle, and Esc closes only popover without exiting Zen', async () => {
    localStorage.setItem('windows-todo-tasks', JSON.stringify([
      {
        ...pending,
        id: 'with-sub',
        title: '带子任务条目',
        createdAt: '2026-10-21T08:00:00Z',
        subtasks: [
          { id: 's1', title: '子步骤 1', completed: false, order: 0 },
          { id: 's2', title: '子步骤 2', completed: false, order: 1 },
          { id: 's3', title: '子步骤 3', completed: true, order: 2 },
        ],
      },
      {
        ...pending,
        id: 'all-sub-done',
        title: '子任务全完成条目',
        createdAt: '2026-10-20T09:00:00Z',
        subtasks: [{ id: 's4', title: '子步骤 4', completed: true, order: 0 }],
      },
      { ...pending, id: 'plain', title: '无子任务条目', createdAt: '2026-10-19T08:00:00Z' },
    ]));

    const view = render(<ZenMode onClose={vi.fn()} />);
    await screen.findByText('带子任务条目');

    const badges = view.container.querySelectorAll('.zen-task-subtasks');
    expect(badges).toHaveLength(2);
    expect(badges[0].tagName).toBe('BUTTON');
    expect(badges[0]).toHaveTextContent('1/3');
    expect(badges[0].querySelector('svg')).toBeNull(); // No extra icon inside Zen pill
    expect(badges[0]).not.toHaveClass('is-complete');
    expect(badges[1]).toHaveTextContent('1/1');
    expect(badges[1]).toHaveClass('is-complete');
    expect(screen.queryByText('子步骤 1')).not.toBeInTheDocument();

    // Open popover by clicking the Zen subtask pill
    fireEvent.click(badges[0]);
    const dialog = screen.getByRole('dialog', { name: '带子任务条目 子任务' });
    expect(dialog).toBeVisible();

    // Checking "子步骤 1" moves it to the end and persists
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '完成子任务：子步骤 1' }));
    await waitFor(async () => {
      const saved = (await api.tasks.getTasks()).data!.find((t) => t.id === 'with-sub');
      expect(saved?.subtasks?.map((s) => [s.id, s.completed, s.order])).toEqual([
        ['s2', false, 0],
        ['s3', true, 1],
        ['s1', true, 2],
      ]);
    });
    expect(badges[0]).toHaveTextContent('2/3');

    // Unchecking "子步骤 3" moves it to the top and persists
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '取消完成子任务：子步骤 3' }));
    await waitFor(async () => {
      const saved = (await api.tasks.getTasks()).data!.find((t) => t.id === 'with-sub');
      expect(saved?.subtasks?.map((s) => [s.id, s.completed, s.order])).toEqual([
        ['s3', false, 0],
        ['s2', false, 1],
        ['s1', true, 2],
      ]);
    });

    // Pressing Esc closes only the subtask popover and keeps Zen mode active
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '带子任务条目 子任务' })).not.toBeInTheDocument();
    expect(useSettingsStore.getState().settings.zenMode?.active).toBe(true);
  });
});
