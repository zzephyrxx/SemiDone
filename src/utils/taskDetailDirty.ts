import type { Attachment, Priority, RecurrenceRule, Subtask, Task } from '../types';
import { sortSubtasks } from './subtasks';

export interface TaskDetailDraft {
  title: string;
  description: string;
  priority: Priority;
  dueDate: string;
  recurrence: RecurrenceRule | undefined;
  attachments: Attachment[];
  subtasks?: Subtask[];
}

function normalizeOptionalString(value?: string): string {
  return value ?? '';
}

function normalizeNumberArray(values?: number[]): number[] {
  return values ? [...values].sort((a, b) => a - b) : [];
}

function areNumberArraysEqual(a?: number[], b?: number[]): boolean {
  const left = normalizeNumberArray(a);
  const right = normalizeNumberArray(b);
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function areRecurrencesEqual(a?: RecurrenceRule, b?: RecurrenceRule): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.type === b.type &&
    a.interval === b.interval &&
    areNumberArraysEqual(a.daysOfWeek, b.daysOfWeek) &&
    areNumberArraysEqual(a.daysOfMonth, b.daysOfMonth)
  );
}

function areAttachmentsEqual(a?: Attachment[], b?: Attachment[]): boolean {
  const left = a ?? [];
  const right = b ?? [];
  if (left.length !== right.length) return false;
  return left.every((item, index) => {
    const other = right[index];
    return (
      item.id === other.id &&
      item.name === other.name &&
      item.size === other.size &&
      item.type === other.type &&
      normalizeOptionalString(item.path) === normalizeOptionalString(other.path)
    );
  });
}

function areSubtasksEqual(draftSubtasks?: Subtask[], originalSubtasks?: Subtask[]): boolean {
  if (draftSubtasks === undefined) return true;
  const left = draftSubtasks;
  const right = sortSubtasks(originalSubtasks);
  if (left.length !== right.length) return false;
  return left.every((item, index) => {
    const other = right[index];
    return (
      item.id === other.id &&
      item.title.trim() === other.title.trim() &&
      Boolean(item.completed) === Boolean(other.completed)
    );
  });
}

export function hasTaskDetailChanges(original: Task, draft: TaskDetailDraft): boolean {
  if (normalizeOptionalString(draft.title) !== normalizeOptionalString(original.title)) return true;
  if (normalizeOptionalString(draft.description) !== normalizeOptionalString(original.description)) return true;
  if (draft.priority !== original.priority) return true;
  if (normalizeOptionalString(draft.dueDate) !== normalizeOptionalString(original.dueDate)) return true;
  if (!areRecurrencesEqual(draft.recurrence, original.recurrence)) return true;
  if (!areAttachmentsEqual(draft.attachments, original.attachments)) return true;
  if (!areSubtasksEqual(draft.subtasks, original.subtasks)) return true;
  return false;
}
