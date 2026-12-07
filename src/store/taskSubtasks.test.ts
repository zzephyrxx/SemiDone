import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateTaskRequest, Task } from '../types';
import { getFilteredTasks, useTaskStore } from './taskStore';

const apiMocks = vi.hoisted(() => ({
  updateTask: vi.fn(),
  createTask: vi.fn(),
}));

vi.mock('../api/tauri', () => ({
  api: {
    tasks: apiMocks,
  },
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn() },
}));

describe('taskStore subtasks integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useTaskStore.setState({
      tasks: [],
      filteredTasks: [],
      filter: 'all',
      searchQuery: '',
      sortConfig: { field: 'createdAt', order: 'desc' },
      celebration: { show: false, message: '', isAllComplete: false },
    });
  });

  it('clones subtasks into the next recurring task with completed reset to false and fresh ids', async () => {
    const recurringTask: Task = {
      id: 'rec-1',
      title: '每周例会准备',
      description: '整理议程',
      completed: false,
      priority: 'high',
      dueDate: '2026-12-05T09:00:00.000Z',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-01T08:00:00.000Z',
      recurrence: { type: 'week', interval: 1 },
      subtasks: [
        {
          id: 'orig-sub-2',
          title: '汇总指标',
          completed: true,
          order: 1,
          createdAt: '2026-12-01T08:00:00.000Z',
          updatedAt: '2026-12-02T08:00:00.000Z',
        },
        {
          id: 'orig-sub-1',
          title: '收集议题',
          completed: true,
          order: 0,
          createdAt: '2026-12-01T08:00:00.000Z',
          updatedAt: '2026-12-02T08:00:00.000Z',
        },
      ],
    };

    useTaskStore.setState({ tasks: [recurringTask], filteredTasks: [recurringTask] });

    apiMocks.updateTask.mockResolvedValue({
      success: true,
      data: { ...recurringTask, completed: true, recurrence: undefined },
    });
    apiMocks.createTask.mockImplementation(async (req: CreateTaskRequest) => ({
      success: true,
      data: {
        id: 'rec-2',
        title: req.title,
        description: req.description,
        completed: false,
        priority: req.priority ?? 'medium',
        dueDate: req.dueDate,
        recurrence: req.recurrence,
        subtasks: req.subtasks,
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
      },
    }));

    await useTaskStore.getState().toggleTaskComplete(recurringTask.id);

    expect(apiMocks.createTask).toHaveBeenCalledOnce();
    const nextReq = apiMocks.createTask.mock.calls[0][0] as CreateTaskRequest;
    expect(nextReq.subtasks).toHaveLength(2);
    expect(nextReq.subtasks!.map((item) => item.title)).toEqual(['收集议题', '汇总指标']);
    expect(nextReq.subtasks!.map((item) => item.order)).toEqual([0, 1]);
    expect(nextReq.subtasks!.every((item) => item.completed === false)).toBe(true);
    // Fresh unique ids and refreshed timestamps
    expect(nextReq.subtasks![0].id).not.toBe('orig-sub-1');
    expect(nextReq.subtasks![1].id).not.toBe('orig-sub-2');
    expect(nextReq.subtasks![0].id).not.toBe(nextReq.subtasks![1].id);
    expect(nextReq.subtasks![0].createdAt).not.toBe('2026-12-01T08:00:00.000Z');
    expect(nextReq.subtasks![0].updatedAt).not.toBe('2026-12-02T08:00:00.000Z');
  });

  it('matches subtask titles during search filtering case-insensitively', () => {
    const tasks: Task[] = [
      {
        id: 't1',
        title: '版本发布',
        description: '准备上线',
        completed: false,
        priority: 'high',
        createdAt: '2026-12-01T08:00:00Z',
        updatedAt: '2026-12-01T08:00:00Z',
        subtasks: [
          { id: 's1', title: '验证 macOS AppStore 打包', completed: false, order: 0 },
        ],
      },
      {
        id: 't2',
        title: '日常整理',
        completed: false,
        priority: 'low',
        createdAt: '2026-12-02T08:00:00Z',
        updatedAt: '2026-12-02T08:00:00Z',
      },
    ];

    const matched = getFilteredTasks(tasks, 'pending', 'appstore', {
      field: 'createdAt',
      order: 'desc',
    });
    expect(matched.map((t) => t.id)).toEqual(['t1']);

    const unmatched = getFilteredTasks(tasks, 'pending', '不存在的关键词', {
      field: 'createdAt',
      order: 'desc',
    });
    expect(unmatched).toEqual([]);
  });
});
