// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TaskDetail from './TaskDetail';
import { hasTaskDetailChanges } from '../utils/taskDetailDirty';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Task } from '../types';

const mocks = vi.hoisted(() => ({
  deleteAttachment: vi.fn().mockResolvedValue({ success: true }),
  getAttachmentAsBase64: vi.fn().mockResolvedValue({ success: false }),
  toastError: vi.fn(),
}));

vi.mock('../api/tauri', () => ({
  isDesktopRuntime: false,
  api: {
    attachment: {
      deleteAttachment: mocks.deleteAttachment,
      getAttachmentAsBase64: mocks.getAttachmentAsBase64,
    },
  },
}));

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('../components/TaskAttachmentsSection', () => ({
  default: () => null,
}));

const taskWithSubtasks: Task = {
  id: 'task-sub-1',
  title: '发布 v8.0',
  description: '完成子任务功能',
  completed: false,
  priority: 'high',
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-01T08:00:00Z',
  subtasks: [
    { id: 'sub-1', title: '实现数据模型', completed: true, order: 0 },
    { id: 'sub-2', title: '补齐前端交互', completed: false, order: 1 },
  ],
};

function renderDetail(
  task: Task = taskWithSubtasks,
  updateTask = vi.fn().mockResolvedValue(true),
) {
  const toggleTaskComplete = vi.fn().mockResolvedValue(undefined);
  useTaskStore.setState({
    tasks: [task],
    updateTask,
    deleteTask: vi.fn().mockResolvedValue(undefined),
    toggleTaskComplete,
  });

  function Shell() {
    return (
      <div>
        <nav aria-label="测试导航">
          <Link to="/">首页</Link>
          <Link to="/settings">设置</Link>
        </nav>
        <Outlet />
      </div>
    );
  }

  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Shell />,
        children: [
          { index: true, element: <div>待办列表首页</div> },
          { path: 'task/:id', element: <TaskDetail /> },
          { path: 'settings', element: <div>应用设置页</div> },
        ],
      },
    ],
    { initialEntries: [`/task/${task.id}`] },
  );

  return {
    router,
    updateTask,
    toggleTaskComplete,
    ...render(<RouterProvider router={router} />),
  };
}

beforeEach(() => {
  mocks.toastError.mockClear();
  useSettingsStore.setState((state) => ({
    settings: { ...state.settings, collapseMode: 'expanded', animationsEnabled: false },
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('TaskDetail subtasks read mode', () => {
  it('supports instant toggle and quick-add via Enter without auto-completing the parent task', async () => {
    const updateTask = vi.fn().mockImplementation(async (_id, updates) => {
      if (updates.subtasks) {
        useTaskStore.setState((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === taskWithSubtasks.id ? { ...t, subtasks: updates.subtasks } : t,
          ),
        }));
      }
      return true;
    });

    const { toggleTaskComplete } = renderDetail(taskWithSubtasks, updateTask);

    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('1/2');
    const secondCheckbox = screen.getByRole('checkbox', { name: '完成子任务：补齐前端交互' });
    fireEvent.click(secondCheckbox);

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(1));
    expect(updateTask).toHaveBeenCalledWith(
      taskWithSubtasks.id,
      expect.objectContaining({
        subtasks: expect.arrayContaining([
          expect.objectContaining({ id: 'sub-1', completed: true }),
          expect.objectContaining({ id: 'sub-2', completed: true }),
        ]),
      }),
    );

    // All subtasks completed highlights badge without auto-completing parent task
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('2/2');
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('全部完成');
    expect(toggleTaskComplete).not.toHaveBeenCalled();
    expect(useTaskStore.getState().tasks[0].completed).toBe(false);

    // Quick-add subtask with Enter key
    const quickInput = screen.getByRole('textbox', { name: '添加子任务' });
    fireEvent.change(quickInput, { target: { value: '  跑通全量测试  ' } });
    fireEvent.keyDown(quickInput, { key: 'Enter' });

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(2));
    expect(quickInput).toHaveValue('');
    expect(screen.getByText('跑通全量测试')).toBeVisible();
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('2/3');
  });

  it('rolls back optimistic toggle and quick-add when persistence fails', async () => {
    const updateTask = vi.fn().mockResolvedValue(false);
    renderDetail(taskWithSubtasks, updateTask);

    const checkbox = screen.getByRole('checkbox', { name: '完成子任务：补齐前端交互' });
    fireEvent.click(checkbox);

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(checkbox).toHaveAttribute('aria-checked', 'false'));
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('1/2');

    // Rejected quick-add rolls back item and restores input text
    updateTask.mockRejectedValueOnce(new Error('disk error'));
    const quickInput = screen.getByRole('textbox', { name: '添加子任务' });
    fireEvent.change(quickInput, { target: { value: '失败回滚项' } });
    fireEvent.keyDown(quickInput, { key: 'Enter' });

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('更新子任务失败'));
    expect(screen.queryByText('失败回滚项')).not.toBeInTheDocument();
    expect(quickInput).toHaveValue('失败回滚项');
  });
});

describe('TaskDetail subtasks edit mode and dirty guard', () => {
  it('supports adding, editing titles, reordering, toggling, deleting to empty, and saving', async () => {
    const updateTask = vi.fn().mockResolvedValue(true);
    renderDetail(taskWithSubtasks, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));

    // Edit second subtask title
    const secondInput = screen.getByRole('textbox', { name: '编辑子任务：补齐前端交互' });
    fireEvent.change(secondInput, { target: { value: '完成 UI 交互' } });

    // Move second subtask up to first position
    fireEvent.click(screen.getByRole('button', { name: '上移子任务：完成 UI 交互' }));

    // Add a third subtask via Enter
    const addInput = screen.getByRole('textbox', { name: '添加子任务' });
    fireEvent.change(addInput, { target: { value: '发布验证' } });
    fireEvent.keyDown(addInput, { key: 'Enter' });

    // Delete "实现数据模型"
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：实现数据模型' }));

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(1));
    const savedSubtasks = updateTask.mock.calls[0][1].subtasks;
    expect(savedSubtasks).toHaveLength(2);
    expect(savedSubtasks[0]).toMatchObject({ id: 'sub-2', title: '完成 UI 交互', order: 0 });
    expect(savedSubtasks[1]).toMatchObject({ title: '发布验证', completed: false, order: 1 });
  });

  it('sends an empty subtasks array when all subtasks are deleted in edit mode', async () => {
    const updateTask = vi.fn().mockResolvedValue(true);
    renderDetail(taskWithSubtasks, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：实现数据模型' }));
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：补齐前端交互' }));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledOnce());
    expect(updateTask).toHaveBeenCalledWith(
      taskWithSubtasks.id,
      expect.objectContaining({ subtasks: [] }),
    );
  });

  it('includes subtask edits in hasTaskDetailChanges and triggers unsaved confirmation on cancel/back/route leave', async () => {
    const cleanDraft = {
      title: taskWithSubtasks.title,
      description: taskWithSubtasks.description ?? '',
      priority: taskWithSubtasks.priority,
      dueDate: '',
      recurrence: undefined,
      attachments: [],
      subtasks: [...taskWithSubtasks.subtasks!],
    };

    expect(hasTaskDetailChanges(taskWithSubtasks, cleanDraft)).toBe(false);
    expect(
      hasTaskDetailChanges(taskWithSubtasks, {
        ...cleanDraft,
        subtasks: [taskWithSubtasks.subtasks![1], taskWithSubtasks.subtasks![0]],
      }),
    ).toBe(true);
    expect(
      hasTaskDetailChanges(taskWithSubtasks, {
        ...cleanDraft,
        subtasks: [
          { ...taskWithSubtasks.subtasks![0], completed: false },
          taskWithSubtasks.subtasks![1],
        ],
      }),
    ).toBe(true);

    renderDetail(taskWithSubtasks);
    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：实现数据模型' }));

    // Clicking Cancel opens unsaved guard dialog
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    const cancelDialog = screen.getByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(cancelDialog).getByRole('button', { name: '继续编辑' }));

    // Clicking sidebar link triggers Data Router blocker
    fireEvent.click(screen.getByRole('link', { name: '设置' }));
    const navDialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(navDialog).getByRole('button', { name: '放弃修改' }));

    await screen.findByText('应用设置页');
  });

  it('preserves optimistic read-mode subtask addition across unrelated parent re-renders while in flight', async () => {
    const taskWithoutSubtasks: Task = {
      ...taskWithSubtasks,
      id: 'task-sub-empty',
      subtasks: undefined,
    };

    let resolveSave!: (value: boolean) => void;
    const updateTask = vi.fn().mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSave = resolve;
        }),
    );

    renderDetail(taskWithoutSubtasks, updateTask);

    const input = screen.getByRole('textbox', { name: '添加子任务' });
    fireEvent.change(input, { target: { value: '首条乐观子任务' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Optimistic item appears immediately
    expect(screen.getByText('首条乐观子任务')).toBeVisible();

    // Trigger an unrelated store re-render while save is still pending (task.subtasks is still undefined)
    useTaskStore.setState((state) => ({
      tasks: [...state.tasks],
    }));

    // Optimistic subtask must not be clobbered by the parent re-render
    expect(screen.getByText('首条乐观子任务')).toBeVisible();

    resolveSave(true);
    await waitFor(() => expect(screen.getByRole('textbox', { name: '添加子任务' })).not.toBeDisabled());
    expect(screen.getByText('首条乐观子任务')).toBeVisible();
  });
});
