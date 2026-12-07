import { describe, expect, it } from 'vitest';
import {
  reindexSubtasks,
  reorderSubtasks,
  toggleSubtaskAndReorder,
} from './subtasks';
import type { Subtask } from '../types';

const sampleSubtasks: Subtask[] = [
  { id: 'a', title: '第一项', completed: false, order: 0 },
  { id: 'b', title: '第二项', completed: false, order: 1 },
  { id: 'c', title: '第三项', completed: true, order: 2 },
];

describe('subtasks reorder helpers', () => {
  it('moves a newly checked subtask to the tail and reindexes order', () => {
    const next = toggleSubtaskAndReorder(sampleSubtasks, 'a', '2026-12-06T08:00:00Z');
    expect(next.map((item) => [item.id, item.completed, item.order])).toEqual([
      ['b', false, 0],
      ['c', true, 1],
      ['a', true, 2],
    ]);
    expect(next[2].updatedAt).toBe('2026-12-06T08:00:00Z');
  });

  it('moves a newly unchecked subtask to the top and reindexes order', () => {
    const next = toggleSubtaskAndReorder(sampleSubtasks, 'c', '2026-12-06T09:00:00Z');
    expect(next.map((item) => [item.id, item.completed, item.order])).toEqual([
      ['c', false, 0],
      ['a', false, 1],
      ['b', false, 2],
    ]);
    expect(next[0].updatedAt).toBe('2026-12-06T09:00:00Z');
  });

  it('reorders subtasks by index and keeps sequential order values', () => {
    expect(reorderSubtasks(sampleSubtasks, 0, 2).map((s) => [s.id, s.order])).toEqual([
      ['b', 0],
      ['c', 1],
      ['a', 2],
    ]);
    expect(reorderSubtasks(sampleSubtasks, 2, 0).map((s) => [s.id, s.order])).toEqual([
      ['c', 0],
      ['a', 1],
      ['b', 2],
    ]);
    expect(reindexSubtasks(sampleSubtasks).map((s) => s.order)).toEqual([0, 1, 2]);
  });
});
