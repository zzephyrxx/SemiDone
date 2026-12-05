import { v4 as uuidv4 } from 'uuid';
import type { Subtask } from '../types';

export interface SubtaskProgress {
  completed: number;
  total: number;
  percentage: number;
  allCompleted: boolean;
}

/**
 * Return subtasks ordered stably by `order` without mutating the input array.
 */
export function sortSubtasks(subtasks?: Subtask[]): Subtask[] {
  if (!subtasks || subtasks.length === 0) return [];
  return subtasks
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const orderDiff = (a.item.order ?? a.index) - (b.item.order ?? b.index);
      return orderDiff !== 0 ? orderDiff : a.index - b.index;
    })
    .map(({ item }) => item);
}

/**
 * Clean blank titles, trim text, guarantee stable ids/timestamps, and normalize sequential `order`.
 * Preserves input array ordering so UI reordering is authoritative on save.
 */
export function normalizeSubtasks(subtasks?: Subtask[], nowIso = new Date().toISOString()): Subtask[] {
  if (!subtasks || subtasks.length === 0) return [];

  const cleaned: Subtask[] = [];
  for (const item of subtasks) {
    const title = item.title.trim();
    if (!title) continue;

    const id = item.id?.trim() ? item.id.trim() : uuidv4();
    const createdAt = item.createdAt?.trim() ? item.createdAt.trim() : nowIso;
    const updatedAt = item.updatedAt?.trim() ? item.updatedAt.trim() : nowIso;

    cleaned.push({
      id,
      title,
      completed: Boolean(item.completed),
      order: cleaned.length,
      createdAt,
      updatedAt,
    });
  }

  return cleaned;
}

/**
 * Create a new subtask item with a fresh UUID and timestamps.
 */
export function createSubtaskItem(
  title: string,
  order: number,
  nowIso = new Date().toISOString(),
): Subtask {
  return {
    id: uuidv4(),
    title: title.trim(),
    completed: false,
    order,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Clone subtasks for the next occurrence of a recurring task:
 * resets all `completed` flags to false, assigns new UUIDs, and refreshes timestamps.
 */
export function cloneSubtasksForRecurrence(
  subtasks?: Subtask[],
  nowIso = new Date().toISOString(),
): Subtask[] | undefined {
  const ordered = sortSubtasks(subtasks);
  if (ordered.length === 0) return undefined;

  const cloned: Subtask[] = [];
  for (const item of ordered) {
    const title = item.title.trim();
    if (!title) continue;
    cloned.push({
      id: uuidv4(),
      title,
      completed: false,
      order: cloned.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return cloned.length > 0 ? cloned : undefined;
}

/**
 * Reassign sequential 0-based `order` values without mutating the input array.
 */
export function reindexSubtasks(subtasks: Subtask[]): Subtask[] {
  return subtasks.map((item, index) => ({
    ...item,
    order: index,
  }));
}

/**
 * Toggle a subtask's completion state and reorder:
 * - Checked (incomplete -> completed): move to the end of the list.
 * - Unchecked (completed -> incomplete): move to the top of the list.
 */
export function toggleSubtaskAndReorder(
  subtasks: Subtask[],
  subtaskId: string,
  nowIso = new Date().toISOString(),
): Subtask[] {
  const target = subtasks.find((item) => item.id === subtaskId);
  if (!target) return reindexSubtasks(subtasks);

  const toggled: Subtask = {
    ...target,
    completed: !target.completed,
    updatedAt: nowIso,
  };
  const rest = subtasks.filter((item) => item.id !== subtaskId);
  const ordered = toggled.completed ? [...rest, toggled] : [toggled, ...rest];
  return reindexSubtasks(ordered);
}

/**
 * Move a subtask from `fromIndex` to `toIndex` and reindex `order`.
 */
export function reorderSubtasks(
  subtasks: Subtask[],
  fromIndex: number,
  toIndex: number,
): Subtask[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= subtasks.length ||
    toIndex >= subtasks.length
  ) {
    return reindexSubtasks(subtasks);
  }
  const next = [...subtasks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return reindexSubtasks(next);
}

/**
 * Compute completion progress metrics for a task's subtasks.
 */
export function getSubtaskProgress(subtasks?: Subtask[]): SubtaskProgress {
  if (!subtasks || subtasks.length === 0) {
    return { completed: 0, total: 0, percentage: 0, allCompleted: false };
  }
  const valid = subtasks.filter((item) => item.title.trim().length > 0);
  const total = valid.length;
  if (total === 0) {
    return { completed: 0, total: 0, percentage: 0, allCompleted: false };
  }
  const completed = valid.filter((item) => item.completed).length;
  return {
    completed,
    total,
    percentage: Math.round((completed / total) * 100),
    allCompleted: completed === total,
  };
}
