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
  });

  it('does not render priority badge or quick switcher for completed tasks', () => {
    renderWithRoutes({ ...baseTask, completed: true });

    expect(screen.queryByRole('button', { name: /优先级/ })).not.toBeInTheDocument();
  });
});
