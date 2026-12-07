// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Overlay } from '../ui/Overlay';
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

  it('supports up to 500 characters in the advanced description editor with updated counter and translucent medium priority', () => {
    render(<QuickAddTask onClose={vi.fn()} />);

    const priorityGroup = screen.getByRole('group', { name: '优先级' });
    const mediumBtn = within(priorityGroup).getByRole('button', { name: '中' });
    expect(mediumBtn.className).toContain('bg-amber-500/10');
    expect(mediumBtn.className).toContain('dark:bg-amber-400/15');

    fireEvent.click(screen.getByRole('button', { name: '显示高级选项' }));
    const desc = screen.getByRole('textbox', { name: '待办描述' });
    expect(desc).toHaveAttribute('maxLength', '500');
    expect(screen.getByText('0/500')).toBeVisible();

    const sample = '第一行描述\n第二行描述';
    fireEvent.change(desc, { target: { value: sample } });
    expect(screen.getByText(`${sample.length}/500`)).toBeVisible();
  });

  it('renders initial subtasks above the add input, supports GripVertical drag/keyboard reorder, and removes items without prematurely submitting', async () => {
    const onClose = vi.fn();
    render(<QuickAddTask onClose={onClose} />);

    // Subtask input stays hidden while advanced options are collapsed
    expect(screen.queryByRole('textbox', { name: '添加子任务' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '带初始子任务的待办' } });
    fireEvent.click(screen.getByRole('button', { name: '显示高级选项' }));

    const subtaskInput = screen.getByRole('textbox', { name: '添加子任务' });
    fireEvent.change(subtaskInput, { target: { value: '第一步：设计' } });
    fireEvent.keyDown(subtaskInput, { key: 'Enter' });

    // Enter adds subtask without closing/submitting modal
    expect(onClose).not.toHaveBeenCalled();
    expect(subtaskInput).toHaveValue('');
    expect(screen.getByText('第一步：设计')).toBeVisible();

    // Subtask list appears ABOVE the add input in DOM order
    const list = screen.getByRole('list', { name: '初始子任务列表' });
    expect(list.compareDocumentPosition(subtaskInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(subtaskInput, { target: { value: '第二步：临时项' } });
    fireEvent.keyDown(subtaskInput, { key: 'Enter' });
    fireEvent.change(subtaskInput, { target: { value: '第三步：验证' } });
    fireEvent.click(screen.getByRole('button', { name: '确认添加子任务' }));

    // GripVertical handle is positioned immediately to the left of the delete button
    const dragHandle = screen.getByRole('button', { name: '拖动排序子任务：第三步：验证' });
    const deleteBtn = screen.getByRole('button', { name: '删除子任务：第三步：验证' });
    expect(dragHandle.nextElementSibling).toBe(deleteBtn);
    expect(dragHandle.querySelectorAll('circle')).toHaveLength(6);

    // Keyboard ArrowUp moves third item above second item
    fireEvent.keyDown(dragHandle, { key: 'ArrowUp' });

    // Delete the item now at the bottom
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：第二步：临时项' }));
    expect(screen.queryByText('第二步：临时项')).not.toBeInTheDocument();

    // Keyboard ArrowUp moves "第三步：验证" to the very top
    fireEvent.keyDown(screen.getByRole('button', { name: '拖动排序子任务：第三步：验证' }), { key: 'ArrowUp' });

    const check = screen.getByRole('checkbox', { name: '完成子任务：第一步：设计' });
    const title = screen.getByText('第一步：设计');
    fireEvent.click(title);
    fireEvent.click(title.closest('li')!);
    fireEvent.click(screen.getByRole('button', { name: '拖动排序子任务：第一步：设计' }));
    expect(check).not.toBeChecked();
    fireEvent.click(check);
    expect(check).toBeChecked();

    fireEvent.submit(screen.getByRole('textbox', { name: '待办标题' }).closest('form')!);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    const saved: Task[] = JSON.parse(localStorage.getItem('windows-todo-tasks')!);
    expect(saved).toHaveLength(1);
    expect(saved[0].subtasks).toHaveLength(2);
    expect(saved[0].subtasks!.map((item) => ({ title: item.title, completed: item.completed, order: item.order }))).toEqual([
      { title: '第三步：验证', completed: false, order: 0 },
      { title: '第一步：设计', completed: true, order: 1 },
    ]);
  });

  it('guards against duplicate task creation on rapid Cmd/Ctrl+Enter presses while submitting', async () => {
    const onClose = vi.fn();
    render(<QuickAddTask onClose={onClose} />);

    const titleInput = screen.getByRole('textbox', { name: '待办标题' });
    fireEvent.change(titleInput, { target: { value: '防重复提交测试' } });

    fireEvent.keyDown(titleInput, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(titleInput, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(titleInput, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    const saved: Task[] = JSON.parse(localStorage.getItem('windows-todo-tasks')!);
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('防重复提交测试');
  });

  it('constrains the QuickAddTask overlay dialog width within narrow windows', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(resolve('src/styles', 'ui.css'), 'utf8');
    document.head.append(style);

    try {
      render(
        <Overlay open label="新建待办" onClose={vi.fn()} dialogClassName="ui-overlay-dialog--quick-add">
          <QuickAddTask onClose={vi.fn()} />
        </Overlay>,
      );

      const dialog = screen.getByRole('dialog', { name: '新建待办' });
      const overlay = dialog.parentElement!;
      const card = dialog.querySelector('.quick-add-card') as HTMLElement;
      expect(getComputedStyle(overlay).gridTemplateColumns).toBe('minmax(0, 1fr)');
      expect(getComputedStyle(dialog).minWidth).toBe('0px');
      expect(getComputedStyle(dialog).maxWidth).toBe('min(460px, calc(100vw - 32px))');
      expect(getComputedStyle(card).minWidth).toBe('0px');
      expect(getComputedStyle(card).overflowX).toBe('hidden');
    } finally {
      style.remove();
    }
  });
});
