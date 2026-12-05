// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { dataApi, taskApi } from './localStorage';
import type { Task } from '../types';

beforeEach(() => localStorage.clear());

describe('localStorage subtasks persistence', () => {
  it('normalizes subtasks on create, preserves them when omitted, and clears them when updated with []', async () => {
    const created = await taskApi.createTask({
      title: '支持子任务',
      subtasks: [
        { id: 's1', title: '  设计模型  ', completed: false, order: 5 },
        { id: 's-blank', title: '   ', completed: false, order: 6 },
        { id: 's2', title: '编写测试', completed: true, order: 1 },
      ],
    });
    expect(created.success).toBe(true);
    const id = created.data!.id;

    expect(created.data!.subtasks).toHaveLength(2);
    expect(created.data!.subtasks![0]).toMatchObject({
      id: 's1',
      title: '设计模型',
      completed: false,
      order: 0,
    });
    expect(created.data!.subtasks![1]).toMatchObject({
      id: 's2',
      title: '编写测试',
      completed: true,
      order: 1,
    });

    // Updating another field without subtasks preserves existing subtasks
    await taskApi.updateTask(id, { title: '更新标题后保留子任务' });
    const afterTitleEdit = (await taskApi.getTasks()).data![0];
    expect(afterTitleEdit.title).toBe('更新标题后保留子任务');
    expect(afterTitleEdit.subtasks).toHaveLength(2);

    // Passing explicit empty array clears the last subtasks and persists cleanly
    await taskApi.updateTask(id, { subtasks: [] });
    const afterClear = (await taskApi.getTasks()).data![0];
    expect(afterClear.subtasks).toBeUndefined();
    expect(afterClear).not.toHaveProperty('subtasks');
  });

  it('preserves subtasks across exportData and importData (both wrapped object and raw Task[])', async () => {
    await taskApi.createTask({
      title: '导出测试',
      subtasks: [
        { id: 'exp-1', title: '步骤 A', completed: true, order: 0 },
        { id: 'exp-2', title: '步骤 B', completed: false, order: 1 },
      ],
    });

    const exported = await dataApi.exportData();
    expect(exported.success).toBe(true);
    localStorage.clear();

    const imported = await dataApi.importData(exported.data!);
    expect(imported.success).toBe(true);
    const restored = (await taskApi.getTasks()).data!;
    expect(restored).toHaveLength(1);
    expect(restored[0].subtasks?.map((item) => ({ id: item.id, title: item.title, completed: item.completed, order: item.order }))).toEqual([
      { id: 'exp-1', title: '步骤 A', completed: true, order: 0 },
      { id: 'exp-2', title: '步骤 B', completed: false, order: 1 },
    ]);

    // Raw Task[] format (matching Tauri backend export_data) also imports cleanly
    const rawTasks: Task[] = [
      {
        id: 'raw-1',
        title: '来自桌面端导出',
        completed: false,
        priority: 'high',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        subtasks: [
          { id: 'r1', title: '  检查兼容  ', completed: true, order: 4 },
          { id: 'r2', title: '   ', completed: false, order: 5 },
        ],
      },
    ];
    const rawImported = await dataApi.importData(JSON.stringify(rawTasks));
    expect(rawImported.success).toBe(true);
    const rawRestored = (await taskApi.getTasks()).data!;
    expect(rawRestored[0].subtasks).toHaveLength(1);
    expect(rawRestored[0].subtasks![0]).toMatchObject({
      id: 'r1',
      title: '检查兼容',
      completed: true,
      order: 0,
    });
  });
});
