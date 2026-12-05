// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Task } from '../types';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import TaskItem from './TaskItem';

const baseTask: Task = {
  id: 'quick-task-1',
  title: '快速编辑卡片测试',
  completed: false,
  priority: 'medium',
  createdAt: '2026-07-17T08:00:00Z',
  updatedAt: '2026-07-17T08:00:00Z',
};

function renderWithRoutes(task: Task, updateTask = vi.fn().mockResolvedValue(undefined)) {
  useTaskStore.setState({
    tasks: [task],
    editingTaskId: null,
    updateTask,
    deleteTask: vi.fn().mockResolvedValue(undefined),
    toggleTaskComplete: vi.fn().mockResolvedValue(undefined),
    setEditingTaskId: vi.fn(),
  });
  return {
    updateTask,
    ...render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <div className="workspace-shell">
                <div className="workspace-page">
                  <div className="home-task-row">
                    <TaskItem task={task} />
                  </div>
                </div>
              </div>
            }
          />
          <Route path="/task/:id" element={<div>任务详情页</div>} />
        </Routes>
      </MemoryRouter>,
    ),
  };
}

beforeEach(() => {
  useSettingsStore.setState((state) => ({
    settings: { ...state.settings, collapseMode: 'expanded', animationsEnabled: false },
  }));
});

afterEach(() => {
  cleanup();
  document.getElementById('quick-edit-styles')?.remove();
  vi.restoreAllMocks();
});

describe('TaskItem quick priority switcher', () => {
  it('opens a portal priority menu, updates priority without navigating to detail, and restores focus', () => {
    const style = document.createElement('style');
    style.id = 'quick-edit-styles';
    style.textContent = readFileSync(resolve('src/styles/workspace.css'), 'utf8').replace(
      /calc\((\d+(?:\.\d+)?)px \* var\(--ui-font-scale(?:, 1)?\)\)/g,
      '$1px',
    );
    document.head.append(style);

    const { updateTask, container } = renderWithRoutes(baseTask);

    const badge = screen.getByRole('button', { name: '优先级：中，点击修改' });
    expect(badge).toHaveAttribute('aria-haspopup', 'menu');
    expect(badge).toHaveAttribute('aria-expanded', 'false');
    expect(getComputedStyle(badge).fontSize).toBe('10px');
    expect(getComputedStyle(badge).borderRadius).toBe('7px');

    fireEvent.click(badge);
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
    expect(badge).toHaveAttribute('aria-expanded', 'true');

    const dialog = screen.getByRole('dialog', { name: '更改优先级' });
    expect(container.querySelector('.task-card')).not.toContainElement(dialog);

    const menu = within(dialog).getByRole('menu', { name: '选择优先级' });
    expect(within(menu).getByRole('menuitemradio', { name: '中' })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemradio', { name: '高' })).toHaveAttribute('aria-checked', 'false');
    expect(within(menu).getByRole('menuitemradio', { name: '低' })).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(within(menu).getByRole('menuitemradio', { name: '高' }));
    expect(updateTask).toHaveBeenCalledWith(baseTask.id, { priority: 'high' });
    expect(screen.queryByRole('dialog', { name: '更改优先级' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
  });

  it('closes priority menu on Escape and outside click without navigating to detail', () => {
    renderWithRoutes(baseTask);

    const badge = screen.getByRole('button', { name: '优先级：中，点击修改' });
    fireEvent.click(badge);
    expect(screen.getByRole('dialog', { name: '更改优先级' })).toBeVisible();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '更改优先级' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
    expect(badge).toHaveFocus();

    // Outside click on overlay backdrop
    fireEvent.click(badge);
    const dialog = screen.getByRole('dialog', { name: '更改优先级' });
    fireEvent.click(dialog.parentElement!);
    expect(screen.queryByRole('dialog', { name: '更改优先级' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    // List scroll closes priority popover without navigating to detail
    fireEvent.click(badge);
    expect(screen.getByRole('dialog', { name: '更改优先级' })).toBeVisible();
    fireEvent.scroll(window);
    expect(screen.queryByRole('dialog', { name: '更改优先级' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    // Window blur closes priority popover without navigating to detail
    fireEvent.click(badge);
    expect(screen.getByRole('dialog', { name: '更改优先级' })).toBeVisible();
    fireEvent.blur(window);
    expect(screen.queryByRole('dialog', { name: '更改优先级' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
  });

  it('does not render priority badge or quick switcher for completed tasks', () => {
    renderWithRoutes({ ...baseTask, completed: true });

    expect(screen.queryByRole('button', { name: /优先级/ })).not.toBeInTheDocument();
  });
});

describe('TaskItem quick due date editing', () => {
  it('opens DueDateDialog when clicking an existing due date, saves changes, clears date, and never bubbles to detail', () => {
    const style = document.createElement('style');
    style.id = 'quick-edit-styles';
    style.textContent = readFileSync(resolve('src/styles/workspace.css'), 'utf8').replace(
      /calc\((\d+(?:\.\d+)?)px \* var\(--ui-font-scale(?:, 1)?\)\)/g,
      '$1px',
    );
    document.head.append(style);

    const taskWithDate: Task = {
      ...baseTask,
      dueDate: '2099-01-15T09:00',
    };
    const { updateTask, container } = renderWithRoutes(taskWithDate);

    const dueBtn = screen.getByRole('button', { name: /修改截止日期/ });
    expect(dueBtn).toHaveAttribute('title', '点击修改截止日期');
    expect(dueBtn).toHaveAttribute('aria-haspopup', 'dialog');
    expect(getComputedStyle(dueBtn).fontSize).toBe('var(--type-caption)');
    expect(getComputedStyle(dueBtn).flexShrink).toBe('1');
    expect(getComputedStyle(dueBtn.lastElementChild!).textOverflow).toBe('ellipsis');
    // When dueDate is set, "创建于" is omitted to keep the footer uncluttered
    expect(screen.queryByText(/创建于/)).not.toBeInTheDocument();

    fireEvent.click(dueBtn);
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    const dialog = screen.getByRole('dialog', { name: '选择截止日期' });
    expect(container.querySelector('.task-card')).not.toContainElement(dialog);

    const picker = within(dialog).getByRole('group', { name: '选择截止日期' });
    // Non-button click inside DueDateDialog must not bubble to TaskDetail
    fireEvent.click(within(picker).getByText('时间'));
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    fireEvent.click(within(picker).getByRole('button', { name: '2099年1月16日' }));
    fireEvent.change(within(picker).getByRole('spinbutton', { name: '小时' }), { target: { value: '15' } });
    fireEvent.change(within(picker).getByRole('spinbutton', { name: '分钟' }), { target: { value: '20' } });
    fireEvent.click(within(picker).getByRole('button', { name: '确定' }));

    expect(updateTask).toHaveBeenCalledWith(taskWithDate.id, { dueDate: '2099-01-16T15:20' });
    expect(screen.queryByRole('dialog', { name: '选择截止日期' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    // Backdrop click closes without navigating to TaskDetail
    fireEvent.click(dueBtn);
    const reopenedDialog = screen.getByRole('dialog', { name: '选择截止日期' });
    fireEvent.click(reopenedDialog.parentElement!);
    expect(screen.queryByRole('dialog', { name: '选择截止日期' })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    // Clear due date
    fireEvent.click(dueBtn);
    const clearDialog = screen.getByRole('dialog', { name: '选择截止日期' });
    fireEvent.click(within(clearDialog).getByRole('button', { name: '清除' }));
    expect(updateTask).toHaveBeenCalledWith(taskWithDate.id, { dueDate: undefined, clearDueDate: true });
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
  });

  it('reveals a lightweight set-due button on hover alongside createdAt for unfinished tasks without a due date', () => {
    const style = document.createElement('style');
    style.id = 'quick-edit-styles';
    style.textContent = readFileSync(resolve('src/styles/workspace.css'), 'utf8').replace(
      /calc\((\d+(?:\.\d+)?)px \* var\(--ui-font-scale(?:, 1)?\)\)/g,
      '$1px',
    );
    document.head.append(style);

    const { updateTask, container } = renderWithRoutes(baseTask);

    expect(screen.getByText(/创建于/)).toBeVisible();
    const card = screen.getByTitle('点击查看详情');
    const setDateBtn = screen.getByRole('button', { name: '设截止' });
    expect(setDateBtn).toHaveClass('opacity-0');
    expect(setDateBtn).toHaveTextContent('设截止');

    // All footer metadata icons share uniform 12px dimensions
    const metaIcons = container.querySelectorAll<HTMLElement>('.task-card-metadata .task-card-meta-item .animated-icon');
    expect(metaIcons.length).toBeGreaterThanOrEqual(2);
    metaIcons.forEach((icon) => {
      expect(getComputedStyle(icon).width).toBe('12px');
      expect(getComputedStyle(icon).height).toBe('12px');
    });

    fireEvent.mouseEnter(card);
    expect(setDateBtn).toHaveClass('opacity-100');

    fireEvent.click(setDateBtn);
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    const dialog = screen.getByRole('dialog', { name: '选择截止日期' });
    const picker = within(dialog).getByRole('group', { name: '选择截止日期' });
    const today = new Date();
    const dayLabel = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;
    fireEvent.click(within(picker).getByRole('button', { name: dayLabel }));
    fireEvent.change(within(picker).getByRole('spinbutton', { name: '小时' }), { target: { value: '10' } });
    fireEvent.change(within(picker).getByRole('spinbutton', { name: '分钟' }), { target: { value: '05' } });
    fireEvent.click(within(picker).getByRole('button', { name: '确定' }));

    const expectedDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(updateTask).toHaveBeenCalledWith(baseTask.id, { dueDate: `${expectedDay}T10:05` });
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
  });

  it('keeps due dates read-only and hides quick set-due for completed tasks', () => {
    renderWithRoutes({ ...baseTask, completed: true, dueDate: '2099-01-15T09:00' });

    expect(screen.getByText(/截止：/)).toBeVisible();
    expect(screen.queryByText(/创建于/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /修改截止日期/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '设截止' })).not.toBeInTheDocument();

    cleanup();
    renderWithRoutes({ ...baseTask, completed: true });
    expect(screen.getByText(/创建于/)).toBeVisible();
    expect(screen.queryByRole('button', { name: '设截止' })).not.toBeInTheDocument();
  });
});

describe('TaskItem subtask progress badge and popover', () => {
  it('opens a portal subtask popover on click, reorders completed to tail and unchecked to top, and keeps completed tasks read-only', async () => {
    const { container } = renderWithRoutes(baseTask);
    expect(container.querySelector('.task-card-subtasks-badge')).not.toBeInTheDocument();

    const partialTask: Task = {
      ...baseTask,
      subtasks: [
        { id: 's1', title: '子任务一', completed: false, order: 0 },
        { id: 's2', title: '子任务二', completed: false, order: 1 },
        { id: 's3', title: '子任务三', completed: true, order: 2 },
      ],
    };

    cleanup();
    const updateTask = vi.fn().mockResolvedValue(true);
    const partialView = renderWithRoutes(partialTask, updateTask);
    const badge = partialView.container.querySelector('.task-card-subtasks-badge')!;
    expect(badge.tagName).toBe('BUTTON');
    expect(badge).toHaveTextContent('1/3');
    expect(badge).not.toHaveClass('is-complete');
    expect(partialView.container.querySelector('.task-card-metadata')).toContainElement(badge as HTMLElement);
    expect(screen.queryByText('子任务一')).not.toBeInTheDocument();

    // Clicking badge opens popover without navigating to detail
    fireEvent.click(badge);
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: `${partialTask.title} 子任务` });
    expect(partialView.container.querySelector('.task-card')).not.toContainElement(dialog);

    // Checking "子任务一" moves it to the tail
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '完成子任务：子任务一' }));
    expect(updateTask).toHaveBeenLastCalledWith(
      partialTask.id,
      expect.objectContaining({
        subtasks: [
          expect.objectContaining({ id: 's2', completed: false, order: 0 }),
          expect.objectContaining({ id: 's3', completed: true, order: 1 }),
          expect.objectContaining({ id: 's1', completed: true, order: 2 }),
        ],
      }),
    );

    // Wait for mutation to finish, then uncheck "子任务三" -> moves to the top
    await screen.findByRole('checkbox', { name: '取消完成子任务：子任务三' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '取消完成子任务：子任务三' }));
    expect(updateTask).toHaveBeenLastCalledWith(
      partialTask.id,
      expect.objectContaining({
        subtasks: [
          expect.objectContaining({ id: 's3', completed: false, order: 0 }),
          expect.objectContaining({ id: 's2', completed: false, order: 1 }),
          expect.objectContaining({ id: 's1', completed: true, order: 2 }),
        ],
      }),
    );

    // Escape closes popover without navigating to detail
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: `${partialTask.title} 子任务` })).not.toBeInTheDocument();
    expect(screen.queryByText('任务详情页')).not.toBeInTheDocument();

    // Scroll & window blur close popover
    fireEvent.click(badge);
    expect(screen.getByRole('dialog', { name: `${partialTask.title} 子任务` })).toBeVisible();
    fireEvent.scroll(window);
    expect(screen.queryByRole('dialog', { name: `${partialTask.title} 子任务` })).not.toBeInTheDocument();

    fireEvent.click(badge);
    expect(screen.getByRole('dialog', { name: `${partialTask.title} 子任务` })).toBeVisible();
    fireEvent.blur(window);
    expect(screen.queryByRole('dialog', { name: `${partialTask.title} 子任务` })).not.toBeInTheDocument();

    // Completed task still opens subtask popover, but checkboxes are disabled (read-only)
    cleanup();
    const completedUpdate = vi.fn().mockResolvedValue(true);
    const completeTask: Task = {
      ...baseTask,
      completed: true,
      subtasks: [
        { id: 's1', title: '子任务一', completed: true, order: 0 },
        { id: 's2', title: '子任务二', completed: true, order: 1 },
      ],
    };
    const completeView = renderWithRoutes(completeTask, completedUpdate);
    const completeBadge = completeView.container.querySelector('.task-card-subtasks-badge')!;
    expect(completeBadge).toHaveTextContent('2/2');
    expect(completeBadge).toHaveClass('is-complete');
    expect(completeBadge).toHaveAttribute('aria-label', '子任务进度：2/2，已全部完成');

    fireEvent.click(completeBadge);
    const readonlyDialog = screen.getByRole('dialog', { name: `${completeTask.title} 子任务` });
    expect(within(readonlyDialog).getByText('只读')).toBeVisible();
    const readonlyCheckbox = within(readonlyDialog).getByRole('checkbox', { name: '子任务（只读）：子任务一' });
    expect(readonlyCheckbox).toBeDisabled();
    fireEvent.click(readonlyCheckbox);
    expect(completedUpdate).not.toHaveBeenCalled();
  });
});
