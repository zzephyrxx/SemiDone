// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QuickAddTask from './QuickAddTask';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Task } from '../types';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('windows-todo-tasks', JSON.stringify([]));
  useTaskStore.setState({ tasks: [], filteredTasks: [], editingTaskId: null });
  useSettingsStore.setState((state) => ({
    settings: { ...state.settings, collapseMode: 'expanded', theme: 'light', animationsEnabled: false },
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('QuickAddTask default priority and due date controls', () => {
  it('shows priority and due date by default while keeping description, attachments, and recurrence in advanced options', () => {
    render(<QuickAddTask onClose={vi.fn()} />);

    const priorityGroup = screen.getByRole('group', { name: '优先级' });
    expect(priorityGroup).toBeVisible();
    expect(within(priorityGroup).getByRole('button', { name: '高' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(priorityGroup).getByRole('button', { name: '中' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(priorityGroup).getByRole('button', { name: '低' })).toHaveAttribute('aria-pressed', 'false');

    expect(screen.getByRole('button', { name: '设置截止日期' })).toBeVisible();
    expect(screen.getByRole('button', { name: '显示高级选项' })).toBeVisible();

    // Advanced fields stay collapsed initially
    expect(screen.queryByRole('textbox', { name: '待办描述' })).not.toBeInTheDocument();
    expect(screen.queryByText('点击、拖拽或粘贴上传')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '不重复' })).not.toBeInTheDocument();

    // Expanding advanced options reveals description, attachments, and recurrence
    fireEvent.click(screen.getByRole('button', { name: '显示高级选项' }));
    expect(screen.getByRole('textbox', { name: '待办描述' })).toBeVisible();
    expect(screen.getByText('点击、拖拽或粘贴上传')).toBeVisible();
    expect(screen.getByRole('button', { name: '不重复' })).toBeVisible();
  });

  it('creates a task with chosen priority and due date without expanding advanced options', async () => {
    const onClose = vi.fn();
    render(<QuickAddTask onClose={onClose} />);

    const titleInput = screen.getByRole('textbox', { name: '待办标题' });
    fireEvent.change(titleInput, { target: { value: '直接设定优先级与截止日期' } });

    const priorityGroup = screen.getByRole('group', { name: '优先级' });
    fireEvent.click(within(priorityGroup).getByRole('button', { name: '高' }));
    expect(within(priorityGroup).getByRole('button', { name: '高' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '设置截止日期' }));
    const dateDialog = screen.getByRole('dialog', { name: '选择截止日期' });
    const picker = within(dateDialog).getByRole('group', { name: '选择截止日期' });
    const now = new Date();
    const targetDay = addDays(now, 1);
    if (targetDay.getMonth() !== now.getMonth()) {
      fireEvent.click(within(picker).getByRole('button', { name: '下个月' }));
    }
    fireEvent.click(within(picker).getByRole('button', { name: format(targetDay, 'yyyy年M月d日') }));
    fireEvent.change(within(picker).getByRole('spinbutton', { name: '小时' }), { target: { value: '18' } });
    fireEvent.change(within(picker).getByRole('spinbutton', { name: '分钟' }), { target: { value: '30' } });
    fireEvent.click(within(picker).getByRole('button', { name: '确定' }));

    fireEvent.submit(titleInput.closest('form')!);

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    const saved: Task[] = JSON.parse(localStorage.getItem('windows-todo-tasks')!);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      title: '直接设定优先级与截止日期',
      priority: 'high',
      dueDate: `${format(targetDay, 'yyyy-MM-dd')}T18:30`,
    });
  });

  it('closes on Escape from the form without submitting', () => {
    const onClose = vi.fn();
    render(<QuickAddTask onClose={onClose} />);

    fireEvent.keyDown(screen.getByRole('textbox', { name: '待办标题' }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('supports up to 5000 characters in the advanced description editor with updated counter', () => {
    render(<QuickAddTask onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '显示高级选项' }));
    const desc = screen.getByRole('textbox', { name: '待办描述' });
    expect(desc).toHaveAttribute('maxLength', '5000');
    expect(screen.getByText('0/5000')).toBeVisible();

    const sample = '# 标题\n\n支持长篇 Markdown 描述';
    fireEvent.change(desc, { target: { value: sample } });
    expect(screen.getByText(`${sample.length}/5000`)).toBeVisible();
  });
});
