// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '../components/ConfirmDialog';
import Layout from '../components/Layout';
import TaskDetail from './TaskDetail';
import { hasTaskDetailChanges } from '../utils/taskDetailDirty';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Attachment, Task } from '../types';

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
  default: ({
    isEditing,
    editingAttachments,
    onAttachmentsChange,
    onFilesAdded,
  }: {
    isEditing: boolean;
    editingAttachments: Attachment[];
    onAttachmentsChange: (attachments: Attachment[]) => void;
    onFilesAdded: (attachments: Attachment[]) => void;
  }) =>
    isEditing ? (
      <div>
        <button
          type="button"
          onClick={() => {
            const added: Attachment = {
              id: 'temp-att-1',
              name: 'temp-upload.png',
              size: 2048,
              type: 'image/png',
              path: 'attachments/task-1/temp-upload.png',
              createdAt: '2026-07-17T09:00:00Z',
            };
            onAttachmentsChange([...editingAttachments, added]);
            onFilesAdded([added]);
          }}
        >
          模拟上传临时附件
        </button>
      </div>
    ) : null,
}));

const baseTask: Task = {
  id: 'task-1',
  title: '原始标题',
  description: undefined,
  completed: false,
  priority: 'medium',
  dueDate: undefined,
  attachments: [],
  recurrence: undefined,
  createdAt: '2026-07-17T08:00:00Z',
  updatedAt: '2026-07-17T08:00:00Z',
};

function renderDataRouterDetail(
  task: Task = baseTask,
  updateTask = vi.fn().mockResolvedValue(undefined),
  initialEntries = [`/task/${task.id}`],
) {
  useTaskStore.setState({
    tasks: [task],
    updateTask,
    deleteTask: vi.fn().mockResolvedValue(undefined),
    toggleTaskComplete: vi.fn().mockResolvedValue(undefined),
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
    { initialEntries },
  );

  const view = render(<RouterProvider router={router} />);
  return { router, updateTask, ...view };
}

beforeEach(() => {
  mocks.deleteAttachment.mockClear();
  mocks.toastError.mockClear();
  useSettingsStore.setState((state) => ({
    settings: { ...state.settings, collapseMode: 'expanded', animationsEnabled: false },
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('hasTaskDetailChanges', () => {
  it('normalizes empty strings and undefined for description and dueDate', () => {
    expect(
      hasTaskDetailChanges(baseTask, {
        title: '原始标题',
        description: '',
        priority: 'medium',
        dueDate: '',
        recurrence: undefined,
        attachments: [],
      }),
    ).toBe(false);
  });

  it('detects changes across title, description, priority, dueDate, recurrence, and attachments', () => {
    const clean = {
      title: '原始标题',
      description: '',
      priority: 'medium' as const,
      dueDate: '',
      recurrence: undefined,
      attachments: [],
    };
    expect(hasTaskDetailChanges(baseTask, { ...clean, title: '新标题' })).toBe(true);
    expect(hasTaskDetailChanges(baseTask, { ...clean, description: '补充' })).toBe(true);
    expect(hasTaskDetailChanges(baseTask, { ...clean, priority: 'high' })).toBe(true);
    expect(hasTaskDetailChanges(baseTask, { ...clean, dueDate: '2099-01-15T09:00' })).toBe(true);
    expect(
      hasTaskDetailChanges(baseTask, { ...clean, recurrence: { type: 'week', interval: 1, daysOfWeek: [1, 3] } }),
    ).toBe(true);
    expect(
      hasTaskDetailChanges(baseTask, {
        ...clean,
        attachments: [
          { id: 'a1', name: 'a.txt', size: 10, type: 'text/plain', path: 'a/a.txt', createdAt: '' },
        ],
      }),
    ).toBe(true);

    // Identical recurrence with different weekday ordering is not dirty
    const recurringTask: Task = {
      ...baseTask,
      recurrence: { type: 'week', interval: 1, daysOfWeek: [3, 1] },
    };
    expect(
      hasTaskDetailChanges(recurringTask, {
        ...clean,
        recurrence: { type: 'week', interval: 1, daysOfWeek: [1, 3] },
      }),
    ).toBe(false);
  });
});

describe('ConfirmDialog', () => {
  it('supports both 2-action and 3-action layouts', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const onAlt = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        isOpen
        title="两按钮确认"
        description="确认继续吗？"
        onClose={onCancel}
        actions={[
          { label: '取消', variant: 'secondary', onClick: onCancel },
          { label: '确定', variant: 'primary', onClick: onConfirm },
        ]}
      />,
    );

    const dialog = screen.getByRole('alertdialog', { name: '两按钮确认' });
    expect(within(dialog).getAllByRole('button')).toHaveLength(3); // close + 2 actions
    fireEvent.click(within(dialog).getByRole('button', { name: '确定' }));
    expect(onConfirm).toHaveBeenCalledOnce();

    rerender(
      <ConfirmDialog
        isOpen
        title="三按钮确认"
        description="请选择操作"
        onClose={onCancel}
        actions={[
          { label: '继续编辑', variant: 'secondary', onClick: onCancel },
          { label: '放弃修改', variant: 'danger', onClick: onAlt },
          { label: '保存并离开', variant: 'primary', onClick: onConfirm },
        ]}
      />,
    );

    const threeDialog = screen.getByRole('alertdialog', { name: '三按钮确认' });
    fireEvent.click(within(threeDialog).getByRole('button', { name: '放弃修改' }));
    expect(onAlt).toHaveBeenCalledOnce();
  });
});

describe('TaskDetail unsaved changes guard', () => {
  it('does not show confirmation when leaving or canceling without edits', async () => {
    renderDataRouterDetail();

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('alertdialog', { name: '放弃未保存的修改？' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: '编辑待办' })).toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.queryByRole('alertdialog', { name: '放弃未保存的修改？' })).not.toBeInTheDocument();
    await screen.findByText('待办列表首页');
  });

  it('intercepts Back button: continue editing, discard (cleans temp attachments), and save-and-leave', async () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    renderDataRouterDetail(baseTask, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '修改后的标题' } });
    fireEvent.click(screen.getByRole('button', { name: '模拟上传临时附件' }));

    // 1. Click Back -> dialog appears -> Continue editing keeps draft
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    const dialog = screen.getByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(dialog).getByRole('button', { name: '继续编辑' }));
    expect(screen.queryByRole('alertdialog', { name: '放弃未保存的修改？' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '待办标题' })).toHaveValue('修改后的标题');
    expect(mocks.deleteAttachment).not.toHaveBeenCalled();

    // 2. Click Back -> Discard -> deletes newly uploaded attachment and leaves to Home
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    const discardDialog = screen.getByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(discardDialog).getByRole('button', { name: '放弃修改' }));

    await screen.findByText('待办列表首页');
    expect(mocks.deleteAttachment).toHaveBeenCalledWith('attachments/task-1/temp-upload.png');
    expect(updateTask).not.toHaveBeenCalled();
  });

  it('saves changes and leaves on Back when choosing Save and Leave, and blocks empty title', async () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    renderDataRouterDetail(baseTask, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));

    // Empty title validation failure stays on page
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    const invalidDialog = screen.getByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(invalidDialog).getByRole('button', { name: '保存并离开' }));

    expect(mocks.toastError).toHaveBeenCalledWith('请输入待办标题');
    expect(updateTask).not.toHaveBeenCalled();
    expect(screen.queryByText('待办列表首页')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '待办标题' })).toBeVisible();

    // Valid title saves and leaves
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '保存后离开' } });
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    const validDialog = screen.getByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(validDialog).getByRole('button', { name: '保存并离开' }));

    await screen.findByText('待办列表首页');
    expect(updateTask).toHaveBeenCalledWith(baseTask.id, expect.objectContaining({ title: '保存后离开' }));
  });

  it('intercepts Cancel button with all three actions', async () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    renderDataRouterDetail(baseTask, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '草稿标题' } });

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '放弃未保存的修改？' })).getByRole('button', { name: '继续编辑' }));
    expect(screen.getByRole('textbox', { name: '待办标题' })).toHaveValue('草稿标题');

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '放弃未保存的修改？' })).getByRole('button', { name: '保存并离开' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(baseTask.id, expect.objectContaining({ title: '草稿标题' })));
    await waitFor(() => expect(screen.getByRole('button', { name: '编辑待办' })).toBeVisible());
  });

  it('blocks sidebar/navigation route changes and browser back via Data Router useBlocker', async () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    const { router } = renderDataRouterDetail(baseTask, updateTask, ['/', `/task/${baseTask.id}`]);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '切页拦截测试' } });
    fireEvent.click(screen.getByRole('button', { name: '模拟上传临时附件' }));

    // 1. Click navigation link -> blocked -> continue editing stays on TaskDetail
    fireEvent.click(screen.getByRole('link', { name: '设置' }));
    const navDialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
    expect(screen.queryByText('应用设置页')).not.toBeInTheDocument();
    fireEvent.click(within(navDialog).getByRole('button', { name: '继续编辑' }));
    expect(screen.queryByRole('alertdialog', { name: '放弃未保存的修改？' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '待办标题' })).toHaveValue('切页拦截测试');

    // 2. Router history back -> blocked -> discard cleans attachment and proceeds to previous route
    await act(async () => {
      await router.navigate(-1);
    });
    const backDialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(backDialog).getByRole('button', { name: '放弃修改' }));

    await screen.findByText('待办列表首页');
    expect(mocks.deleteAttachment).toHaveBeenCalledWith('attachments/task-1/temp-upload.png');
    expect(updateTask).not.toHaveBeenCalled();
  });

  it('saves and proceeds to the target route when choosing Save and Leave on navigation block', async () => {
    const updateTask = vi.fn().mockResolvedValue(undefined);
    renderDataRouterDetail(baseTask, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '保存后去设置页' } });

    fireEvent.click(screen.getByRole('link', { name: '设置' }));
    const navDialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(navDialog).getByRole('button', { name: '保存并离开' }));

    await screen.findByText('应用设置页');
    expect(updateTask).toHaveBeenCalledWith(baseTask.id, expect.objectContaining({ title: '保存后去设置页' }));
  });

  it('keeps Layout SelectionIndicator synced with the active route when sidebar navigation is blocked and canceled', async () => {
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

    useTaskStore.setState({
      tasks: [baseTask],
      updateTask: vi.fn().mockResolvedValue(undefined),
      deleteTask: vi.fn().mockResolvedValue(undefined),
      toggleTaskComplete: vi.fn().mockResolvedValue(undefined),
    });

    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <Layout />,
          children: [
            { index: true, element: <div>待办列表首页</div> },
            { path: 'task/:id', element: <TaskDetail /> },
            { path: 'settings', element: <div>应用设置页</div> },
          ],
        },
      ],
      { initialEntries: [`/task/${baseTask.id}`] },
    );

    try {
      render(<RouterProvider router={router} />);
      const nav = screen.getByRole('navigation', { name: '主导航' });
      const links = nav.querySelectorAll<HTMLElement>('.workspace-nav-link');
      links.forEach((link, index) => {
        Object.defineProperties(link, {
          offsetLeft: { configurable: true, value: index * 100 },
          offsetTop: { configurable: true, value: 0 },
          offsetWidth: { configurable: true, value: 96 },
          offsetHeight: { configurable: true, value: 40 },
        });
      });

      // On /task/:id no primary nav tab is active, so indicator starts hidden
      expect(nav.style.getPropertyValue('--selection-opacity')).toBe('0');

      // Make TaskDetail dirty
      fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
      fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '未保存草稿' } });

      // Pointer click sidebar "设置" -> blocked by useBlocker
      const settingsLink = screen.getByRole('link', { name: '设置' });
      fireEvent.pointerDown(settingsLink, { button: 0, clientX: 348, clientY: 20, pointerId: 1 });
      fireEvent.pointerUp(nav, { clientX: 348, clientY: 20, pointerId: 1 });

      const navDialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
      // Indicator must not remain stuck on "设置"
      expect(nav.style.getPropertyValue('--selection-opacity')).toBe('0');

      // Choose "继续编辑" -> still on TaskDetail and indicator remains off "设置"
      fireEvent.click(within(navDialog).getByRole('button', { name: '继续编辑' }));
      expect(screen.queryByRole('alertdialog', { name: '放弃未保存的修改？' })).not.toBeInTheDocument();
      expect(nav.style.getPropertyValue('--selection-opacity')).toBe('0');

      // Now click "设置" again and choose "放弃修改" -> indicator moves onto "设置"
      fireEvent.pointerDown(settingsLink, { button: 0, clientX: 348, clientY: 20, pointerId: 2 });
      fireEvent.pointerUp(nav, { clientX: 348, clientY: 20, pointerId: 2 });
      const discardDialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
      fireEvent.click(within(discardDialog).getByRole('button', { name: '放弃修改' }));

      await screen.findByText('应用设置页');
      expect(settingsLink).toHaveAttribute('aria-current', 'page');
      expect(nav.style.getPropertyValue('--selection-opacity')).toBe('1');
      expect(nav.style.getPropertyValue('--selection-x')).toBe('300px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not delete removed attachments if updateTask fails, and resets blocker cleanly', async () => {
    const existingAttachment: Attachment = {
      id: 'existing-att-1',
      name: 'spec.pdf',
      size: 4096,
      type: 'application/pdf',
      path: 'attachments/task-1/spec.pdf',
      createdAt: '2026-07-17T08:00:00Z',
    };
    const taskWithAtt: Task = { ...baseTask, attachments: [existingAttachment] };
    const updateTask = vi.fn().mockResolvedValue(false);
    renderDataRouterDetail(taskWithAtt, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.change(screen.getByRole('textbox', { name: '待办标题' }), { target: { value: '保存失败标题' } });
    // Upload then navigate away -> save fails
    fireEvent.click(screen.getByRole('button', { name: '模拟上传临时附件' }));
    fireEvent.click(screen.getByRole('link', { name: '设置' }));

    const dialog = await screen.findByRole('alertdialog', { name: '放弃未保存的修改？' });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存并离开' }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledOnce());
    // Blocker dialog closes cleanly and stays on edit page
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog', { name: '放弃未保存的修改？' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByText('应用设置页')).not.toBeInTheDocument();
    // Existing attachment was NOT deleted when save failed
    expect(mocks.deleteAttachment).not.toHaveBeenCalledWith('attachments/task-1/spec.pdf');
  });

  it('cleans up newly uploaded orphan attachments on unmount even when isDirty returns to false', async () => {
    const updateTask = vi.fn().mockResolvedValue(true);
    const { router } = renderDataRouterDetail(baseTask, updateTask);

    fireEvent.click(screen.getByRole('button', { name: '编辑待办' }));
    fireEvent.click(screen.getByRole('button', { name: '模拟上传临时附件' }));
    // Navigate away bypassing dirty blocker (e.g., task removed or clean state)
    useTaskStore.setState({ tasks: [] });

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() =>
      expect(mocks.deleteAttachment).toHaveBeenCalledWith('attachments/task-1/temp-upload.png'),
    );
  });
});
