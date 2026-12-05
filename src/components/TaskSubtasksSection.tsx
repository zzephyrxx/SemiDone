import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Circle,
  ListTodo,
  Plus,
  Trash2,
} from '../ui/icons';
import type { Subtask } from '../types';
import {
  createSubtaskItem,
  getSubtaskProgress,
  sortSubtasks,
} from '../utils/subtasks';

interface TaskSubtasksSectionProps {
  taskId?: string;
  taskSubtasks?: Subtask[];
  editingSubtasks: Subtask[];
  isEditing: boolean;
  onEditingSubtasksChange: (subtasks: Subtask[]) => void;
  onQuickUpdateSubtasks: (subtasks: Subtask[]) => Promise<boolean>;
}

const MAX_SUBTASK_TITLE_LENGTH = 200;

function reindexSubtasks(items: Subtask[]): Subtask[] {
  return items.map((item, index) => ({
    ...item,
    order: index,
  }));
}

export default function TaskSubtasksSection({
  taskId,
  taskSubtasks,
  editingSubtasks,
  isEditing,
  onEditingSubtasksChange,
  onQuickUpdateSubtasks,
}: TaskSubtasksSectionProps) {
  const [readSubtasks, setReadSubtasks] = useState<Subtask[]>(() => sortSubtasks(taskSubtasks));
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [isMutating, setIsMutating] = useState(false);
  const mutatingRef = useRef(false);
  const mountedRef = useRef(true);
  const activeTaskIdRef = useRef(taskId);
  activeTaskIdRef.current = taskId;
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const latestTaskSubtasksRef = useRef(taskSubtasks);
  latestTaskSubtasksRef.current = taskSubtasks;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    mutatingRef.current = false;
    setIsMutating(false);
    setNewSubtaskTitle('');
    setReadSubtasks(sortSubtasks(latestTaskSubtasksRef.current));
  }, [taskId]);

  useEffect(() => {
    if (mutatingRef.current) return;
    setReadSubtasks(sortSubtasks(taskSubtasks));
  }, [taskSubtasks]);

  useEffect(() => {
    setNewSubtaskTitle('');
  }, [isEditing]);

  const activeList = isEditing ? editingSubtasks : readSubtasks;
  const progress = getSubtaskProgress(activeList);

  const handleReadToggle = async (subtaskId: string) => {
    if (mutatingRef.current) return;
    const requestTaskId = activeTaskIdRef.current;
    const initialTaskSubtasks = latestTaskSubtasksRef.current;
    const previous = readSubtasks;
    const now = new Date().toISOString();
    const next = reindexSubtasks(
      previous.map((item) =>
        item.id === subtaskId
          ? { ...item, completed: !item.completed, updatedAt: now }
          : item,
      ),
    );

    mutatingRef.current = true;
    setIsMutating(true);
    setReadSubtasks(next);
    try {
      const ok = await onQuickUpdateSubtasks(next);
      if (!mountedRef.current || activeTaskIdRef.current !== requestTaskId) return;
      if (!ok) {
        setReadSubtasks(previous);
      } else if (latestTaskSubtasksRef.current !== initialTaskSubtasks) {
        setReadSubtasks(sortSubtasks(latestTaskSubtasksRef.current));
      }
    } catch {
      if (!mountedRef.current || activeTaskIdRef.current !== requestTaskId) return;
      setReadSubtasks(previous);
    } finally {
      if (mountedRef.current && activeTaskIdRef.current === requestTaskId) {
        mutatingRef.current = false;
        setIsMutating(false);
      }
    }
  };

  const handleReadAdd = async () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed || mutatingRef.current) return;

    const requestTaskId = activeTaskIdRef.current;
    const initialTaskSubtasks = latestTaskSubtasksRef.current;
    const previous = readSubtasks;
    const added = createSubtaskItem(trimmed, previous.length);
    const next = reindexSubtasks([...previous, added]);

    mutatingRef.current = true;
    setIsMutating(true);
    setReadSubtasks(next);
    setNewSubtaskTitle('');

    try {
      const ok = await onQuickUpdateSubtasks(next);
      if (!mountedRef.current || activeTaskIdRef.current !== requestTaskId) return;
      if (!ok) {
        setReadSubtasks(previous);
        if (!isEditingRef.current) {
          setNewSubtaskTitle(trimmed);
        }
      } else if (latestTaskSubtasksRef.current !== initialTaskSubtasks) {
        setReadSubtasks(sortSubtasks(latestTaskSubtasksRef.current));
      }
    } catch {
      if (!mountedRef.current || activeTaskIdRef.current !== requestTaskId) return;
      setReadSubtasks(previous);
      if (!isEditingRef.current) {
        setNewSubtaskTitle(trimmed);
      }
    } finally {
      if (mountedRef.current && activeTaskIdRef.current === requestTaskId) {
        mutatingRef.current = false;
        setIsMutating(false);
      }
    }
  };

  const handleEditAdd = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    const added = createSubtaskItem(trimmed, editingSubtasks.length);
    onEditingSubtasksChange(reindexSubtasks([...editingSubtasks, added]));
    setNewSubtaskTitle('');
  };

  const handleEditToggle = (subtaskId: string) => {
    const now = new Date().toISOString();
    onEditingSubtasksChange(
      reindexSubtasks(
        editingSubtasks.map((item) =>
          item.id === subtaskId
            ? { ...item, completed: !item.completed, updatedAt: now }
            : item,
        ),
      ),
    );
  };

  const handleEditTitleChange = (subtaskId: string, value: string) => {
    const now = new Date().toISOString();
    onEditingSubtasksChange(
      editingSubtasks.map((item) =>
        item.id === subtaskId ? { ...item, title: value, updatedAt: now } : item,
      ),
    );
  };

  const handleEditMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= editingSubtasks.length) return;
    const next = [...editingSubtasks];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onEditingSubtasksChange(reindexSubtasks(next));
  };

  const handleEditDelete = (subtaskId: string) => {
    onEditingSubtasksChange(
      reindexSubtasks(editingSubtasks.filter((item) => item.id !== subtaskId)),
    );
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (isEditing) {
        handleEditAdd();
      } else {
        void handleReadAdd();
      }
    }
  };

  return (
    <section aria-label="子任务" className="task-subtasks-section pt-1">
      <div className="flex items-center justify-between gap-2 mb-2">
        <label
          htmlFor="task-detail-subtask-input"
          className="text-sm font-medium text-muted-foreground flex items-center"
        >
          <ListTodo className="w-4 h-4 mr-2" />
          子任务
        </label>

        {progress.total > 0 && (
          <span
            data-testid="task-subtasks-progress-badge"
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors ${
              progress.allCompleted
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-border bg-muted/60 text-muted-foreground'
            }`}
          >
            <span>
              {progress.completed}/{progress.total}
            </span>
            {progress.allCompleted && <span>全部完成</span>}
          </span>
        )}
      </div>

      {progress.total > 0 && (
        <div
          role="progressbar"
          aria-label="子任务完成进度"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.completed}
          className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              progress.allCompleted ? 'bg-emerald-500' : 'bg-primary'
            }`}
            style={{ width: `${progress.percentage}%` }}
          />
        </div>
      )}

      {activeList.length > 0 && (
        <ul className="space-y-1.5 mb-2.5" aria-label="子任务列表">
          {activeList.map((subtask, index) => (
            <li
              key={subtask.id}
              className="flex items-center gap-2 rounded-lg border border-border/60 bg-background/70 px-2.5 py-1.5 transition-colors hover:border-border"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={subtask.completed}
                disabled={!isEditing && isMutating}
                aria-label={
                  subtask.completed
                    ? `取消完成子任务：${subtask.title || `第 ${index + 1} 项`}`
                    : `完成子任务：${subtask.title || `第 ${index + 1} 项`}`
                }
                onClick={() => {
                  if (isEditing) {
                    handleEditToggle(subtask.id);
                  } else {
                    void handleReadToggle(subtask.id);
                  }
                }}
                className={`flex-shrink-0 rounded-full p-0.5 transition-colors disabled:opacity-50 ${
                  subtask.completed
                    ? 'text-emerald-600 hover:text-emerald-700'
                    : 'text-muted-foreground hover:text-primary'
                }`}
              >
                {subtask.completed ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <Circle className="w-4 h-4" />
                )}
              </button>

              {isEditing ? (
                <>
                  <input
                    type="text"
                    value={subtask.title}
                    onChange={(e) => handleEditTitleChange(subtask.id, e.target.value)}
                    aria-label={`编辑子任务：${subtask.title || `第 ${index + 1} 项`}`}
                    placeholder="输入子任务内容..."
                    maxLength={MAX_SUBTASK_TITLE_LENGTH}
                    className={`min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 text-sm focus:bg-background focus:outline-none focus:ring-1 focus:ring-primary ${
                      subtask.completed ? 'line-through text-muted-foreground' : 'text-foreground'
                    }`}
                  />

                  <div className="flex flex-shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleEditMove(index, -1)}
                      aria-label={`上移子任务：${subtask.title || `第 ${index + 1} 项`}`}
                      title="上移"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === activeList.length - 1}
                      onClick={() => handleEditMove(index, 1)}
                      aria-label={`下移子任务：${subtask.title || `第 ${index + 1} 项`}`}
                      title="下移"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditDelete(subtask.id)}
                      aria-label={`删除子任务：${subtask.title || `第 ${index + 1} 项`}`}
                      title="删除子任务"
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void handleReadToggle(subtask.id)}
                  className={`task-detail-text flex-1 text-left text-sm transition-colors disabled:opacity-60 ${
                    subtask.completed
                      ? 'line-through text-muted-foreground'
                      : 'text-foreground'
                  }`}
                >
                  {subtask.title}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <input
          id="task-detail-subtask-input"
          type="text"
          value={newSubtaskTitle}
          disabled={!isEditing && isMutating}
          onChange={(e) => setNewSubtaskTitle(e.target.value)}
          onKeyDown={handleInputKeyDown}
          aria-label="添加子任务"
          placeholder={isEditing ? '添加子任务，按回车添加...' : '添加子任务，按回车保存...'}
          maxLength={MAX_SUBTASK_TITLE_LENGTH}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
        />
        <button
          type="button"
          disabled={!newSubtaskTitle.trim() || (!isEditing && isMutating)}
          onClick={() => {
            if (isEditing) {
              handleEditAdd();
            } else {
              void handleReadAdd();
            }
          }}
          aria-label="确认添加子任务"
          title="添加子任务"
          className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>添加</span>
        </button>
      </div>
    </section>
  );
}
