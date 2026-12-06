// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    { id: 'sub-1', title: '实现数据模型', completed: false, order: 0 },
    { id: 'sub-2', title: '补齐前端交互', completed: false, order: 1 },
    { id: 'sub-3', title: '历史完成项', completed: true, order: 2 },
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
  vi.unstubAllGlobals();
});

describe('TaskDetail subtasks read mode', () => {
  it('hides the add input, narrows progress bar to 95%, reorders on toggle (checked->tail, unchecked->top), and supports drag/keyboard reorder', async () => {
    vi.stubGlobal(
      'PointerEvent',
      class extends MouseEvent {
        pointerId: number;
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.pointerId = init.pointerId ?? 1;
        }
      },
    );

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

    // Read mode must NOT render the add-subtask input
    expect(screen.queryByRole('textbox', { name: '添加子任务' })).not.toBeInTheDocument();

    // Progress bar is narrowed by 5% (95% width)
    const progressBar = screen.getByRole('progressbar', { name: '子任务完成进度' });
    expect(progressBar).toHaveClass('w-[95%]');

    // Checking "实现数据模型" moves it to the tail
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('1/3');
    const title = screen.getByText('实现数据模型');
    fireEvent.click(title);
    fireEvent.click(title.closest('li')!);
    fireEvent.click(screen.getByRole('button', { name: '拖动排序子任务：实现数据模型' }));
    expect(updateTask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: '完成子任务：实现数据模型' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(1));
    expect(updateTask.mock.calls[0][1].subtasks.map((s: { id: string; completed: boolean }) => [s.id, s.completed])).toEqual([
      ['sub-2', false],
      ['sub-3', true],
      ['sub-1', true],
    ]);
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('2/3');
    expect(toggleTaskComplete).not.toHaveBeenCalled();

    // Unchecking "历史完成项" moves it to the top
    fireEvent.click(screen.getByRole('checkbox', { name: '取消完成子任务：历史完成项' }));
    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(2));
    expect(updateTask.mock.calls[1][1].subtasks.map((s: { id: string; completed: boolean }) => [s.id, s.completed])).toEqual([
      ['sub-3', false],
      ['sub-2', false],
      ['sub-1', true],
    ]);

    // Pointer Events drag reorder in read mode immediately persists
    const listItems = within(screen.getByRole('list', { name: '子任务列表' })).getAllByRole('listitem');
    listItems.forEach((li, idx) => {
      vi.spyOn(li, 'getBoundingClientRect').mockReturnValue({
        top: idx * 40,
        bottom: (idx + 1) * 40,
        height: 40,
        left: 0,
        right: 300,
        width: 300,
        x: 0,
        y: idx * 40,
        toJSON: () => ({}),
      } as DOMRect);
    });

    const firstHandle = screen.getByRole<HTMLButtonElement>('button', { name: '拖动排序子任务：历史完成项' });
    firstHandle.setPointerCapture = vi.fn();
    firstHandle.hasPointerCapture = vi.fn(() => true);
    firstHandle.releasePointerCapture = vi.fn();
    expect(firstHandle.querySelectorAll('circle')).toHaveLength(6);
    const thirdHandle = screen.getByRole('button', { name: '拖动排序子任务：实现数据模型' });
    fireEvent.pointerDown(thirdHandle, { button: 0, pointerId: 2, clientY: 100 });
    fireEvent(window, new PointerEvent('pointerup', { pointerId: 2, clientY: 0 }));
    expect(updateTask).toHaveBeenCalledTimes(2);

    fireEvent.pointerDown(firstHandle, { button: 0, pointerId: 1, clientY: 20 });
    expect(firstHandle.setPointerCapture).toHaveBeenCalledWith(1);
    fireEvent.pointerDown(thirdHandle, { button: 0, pointerId: 2, clientY: 100 });
    fireEvent(window, new PointerEvent('pointermove', { pointerId: 2, clientY: 10 }));
    fireEvent(window, new PointerEvent('pointerup', { pointerId: 2, clientY: 10 }));
    expect(updateTask).toHaveBeenCalledTimes(2);
    expect(listItems[0]).toHaveStyle('--subtask-drag-y: 0px');
    fireEvent(window, new PointerEvent('pointermove', { pointerId: 1, clientY: 110 }));
    expect(listItems[0]).toHaveAttribute('data-dragging', 'true');
    expect(listItems[0]).toHaveAttribute('data-reduced-motion', 'true');
    expect(listItems[0]).toHaveStyle('--subtask-drag-y: 90px');
    expect(listItems[1]).toHaveStyle('--subtask-shift-y: -40px');
    expect(listItems[2]).toHaveStyle('--subtask-shift-y: -40px');
    expect(listItems[2]).toHaveAttribute('data-drop-target', 'after');
    fireEvent(window, new PointerEvent('pointermove', { pointerId: 1, clientY: 70 }));
    expect(listItems[1]).toHaveStyle('--subtask-shift-y: -40px');
    expect(listItems[2].style.getPropertyValue('--subtask-shift-y')).toBe('');
    expect(listItems[1]).toHaveAttribute('data-drop-target', 'after');
    expect(listItems[2]).not.toHaveAttribute('data-drop-target');
    fireEvent(window, new PointerEvent('pointermove', { pointerId: 1, clientY: 110 }));
    fireEvent(window, new PointerEvent('pointerup', { pointerId: 1, clientY: 70 }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(3));
    expect(updateTask.mock.calls[2][1].subtasks.map((s: { id: string; order: number }) => [s.id, s.order])).toEqual([
      ['sub-2', 0],
      ['sub-1', 1],
      ['sub-3', 2],
    ]);
    expect(listItems[0]).not.toHaveAttribute('data-dragging');
    expect(listItems[2]).not.toHaveAttribute('data-drop-target');
    expect(firstHandle.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(1);

    fireEvent.pointerDown(firstHandle, { button: 0, pointerId: 3, clientY: 0 });
    fireEvent(window, new PointerEvent('pointermove', { pointerId: 3, clientY: 70 }));
    expect(listItems[0]).toHaveStyle('--subtask-drag-y: 70px');
    act(() => useTaskStore.setState({ tasks: [taskWithSubtasks] }));
    expect(listItems[0]).not.toHaveAttribute('data-dragging');
    expect(firstHandle.releasePointerCapture).toHaveBeenLastCalledWith(3);
    fireEvent(window, new PointerEvent('pointerup', { pointerId: 3, clientY: 70 }));
    expect(updateTask).toHaveBeenCalledTimes(3);
  });

  it('keeps completed tasks strictly read-only without drag handles or interactive checkboxes', () => {
    const completedTask: Task = { ...taskWithSubtasks, completed: true };
    const updateTask = vi.fn().mockResolvedValue(true);
    renderDetail(completedTask, updateTask);

    expect(screen.queryByRole('textbox', { name: '添加子任务' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /拖动排序子任务/ })).not.toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', { name: '完成子任务：实现数据模型' });
    expect(checkbox).toBeDisabled();
    fireEvent.click(checkbox);
    expect(updateTask).not.toHaveBeenCalled();
  });

  it('rolls back optimistic toggle and reorder when persistence fails', async () => {
    const updateTask = vi.fn().mockResolvedValue(false);
    renderDetail(taskWithSubtasks, updateTask);

    const checkbox = screen.getByRole('checkbox', { name: '完成子任务：实现数据模型' });
    fireEvent.click(checkbox);

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(checkbox).toHaveAttribute('aria-checked', 'false'));
    expect(screen.getByTestId('task-subtasks-progress-badge')).toHaveTextContent('1/3');

    // Rejected keyboard reorder rolls back to original order
    updateTask.mockRejectedValueOnce(new Error('disk error'));
    const handle = screen.getByRole('button', { name: '拖动排序子任务：补齐前端交互' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('更新子任务失败'));
    const items = within(screen.getByRole('list', { name: '子任务列表' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('实现数据模型');
    expect(items[1]).toHaveTextContent('补齐前端交互');
  });
});

describe('TaskDetail subtasks edit mode and dirty guard', () => {
  it('places GripVertical drag handle left of Trash2, supports keyboard/drag reorder, toggling, adding at bottom, and deleting to empty', async () => {
    const updateTask = vi.fn().mockResolvedValue(true);
    renderDetail(taskWithSubtasks, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));

    // Edit second subtask title
    const secondInput = screen.getByRole('textbox', { name: '编辑子任务：补齐前端交互' });
    fireEvent.change(secondInput, { target: { value: '完成 UI 交互' } });

    // GripVertical handle sits directly left of the delete button (no up/down chevrons)
    const dragHandle = screen.getByRole('button', { name: '拖动排序子任务：完成 UI 交互' });
    const deleteBtn = screen.getByRole('button', { name: '删除子任务：完成 UI 交互' });
    expect(dragHandle.nextElementSibling).toBe(deleteBtn);
    expect(dragHandle.querySelectorAll('circle')).toHaveLength(6);
    expect(screen.queryByRole('button', { name: /上移子任务/ })).not.toBeInTheDocument();

    // Move second subtask up via ArrowUp
    fireEvent.keyDown(dragHandle, { key: 'ArrowUp' });

    // Add a fourth subtask via Enter at the bottom input
    const addInput = screen.getByRole('textbox', { name: '添加子任务' });
    const list = screen.getByRole('list', { name: '子任务列表' });
    expect(list.compareDocumentPosition(addInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(addInput, { target: { value: '发布验证' } });
    fireEvent.keyDown(addInput, { key: 'Enter' });

    // Delete "实现数据模型" and "历史完成项"
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：实现数据模型' }));
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：历史完成项' }));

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
    fireEvent.click(screen.getByRole('button', { name: '删除子任务：历史完成项' }));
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
        subtasks: [taskWithSubtasks.subtasks![1], taskWithSubtasks.subtasks![0], taskWithSubtasks.subtasks![2]],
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

  it('preserves optimistic read-mode subtask reorder across unrelated parent re-renders while in flight', async () => {
    let resolveSave!: (value: boolean) => void;
    const updateTask = vi.fn().mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSave = resolve;
        }),
    );

    renderDetail(taskWithSubtasks, updateTask);

    const handle = screen.getByRole('button', { name: '拖动排序子任务：补齐前端交互' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });

    // Optimistic reorder applies immediately
    const listBefore = within(screen.getByRole('list', { name: '子任务列表' })).getAllByRole('listitem');
    expect(listBefore[0]).toHaveTextContent('补齐前端交互');

    // Trigger unrelated store re-render while save is still pending
    useTaskStore.setState((state) => ({
      tasks: [...state.tasks],
    }));

    const listDuring = within(screen.getByRole('list', { name: '子任务列表' })).getAllByRole('listitem');
    expect(listDuring[0]).toHaveTextContent('补齐前端交互');

    resolveSave(true);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: '完成子任务：补齐前端交互' })).not.toBeDisabled());
  });
});
