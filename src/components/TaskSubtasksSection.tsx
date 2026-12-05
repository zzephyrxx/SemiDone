import { useI18n } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle,
  Circle,
  GripVertical,
  ListTodo,
  Plus,
  Trash2,
} from '../ui/icons';
import type { Subtask } from '../types';
import {
  createSubtaskItem,
  getSubtaskProgress,
  reindexSubtasks,
  sortSubtasks,
  toggleSubtaskAndReorder,
} from '../utils/subtasks';
import { useSubtaskDragReorder } from '../hooks/useSubtaskDragReorder';

interface TaskSubtasksSectionProps {
  taskId?: string;
  taskCompleted?: boolean;
  taskSubtasks?: Subtask[];
  editingSubtasks: Subtask[];
  isEditing: boolean;
  onEditingSubtasksChange: (subtasks: Subtask[]) => void;
  onQuickUpdateSubtasks: (subtasks: Subtask[]) => Promise<boolean>;
}

const MAX_SUBTASK_TITLE_LENGTH = 200;

export default function TaskSubtasksSection({
  taskId,
  taskCompleted = false,
  taskSubtasks,
  editingSubtasks,
  isEditing,
  onEditingSubtasksChange,
  onQuickUpdateSubtasks,
}: TaskSubtasksSectionProps) {
  const { t } = useI18n();
  const [readSubtasks, setReadSubtasks] = useState<Subtask[]>(() => sortSubtasks(taskSubtasks));
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [isMutating, setIsMutating] = useState(false);
  const mutatingRef = useRef(false);
  const mountedRef = useRef(true);
  const activeTaskIdRef = useRef(taskId);
  activeTaskIdRef.current = taskId;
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
  const readModeLocked = !isEditing && (taskCompleted || isMutating);

  const commitReadMutation = async (next: Subtask[]) => {
    if (mutatingRef.current || taskCompleted) return;
    const requestTaskId = activeTaskIdRef.current;
    const initialTaskSubtasks = latestTaskSubtasksRef.current;
    const previous = readSubtasks;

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

  const handleReadToggle = (subtaskId: string) => {
    if (readModeLocked) return;
    const next = toggleSubtaskAndReorder(readSubtasks, subtaskId);
    void commitReadMutation(next);
  };

  const handleReorder = (reordered: Subtask[]) => {
    if (isEditing) {
      onEditingSubtasksChange(reordered);
    } else {
      void commitReadMutation(reordered);
    }
  };

  const canDragReorder = isEditing ? activeList.length > 1 : !taskCompleted && !isMutating && activeList.length > 1;
  const {
    draggingId,
    setRowRef,
    setHandleRef,
    handlePointerDown,
    handleKeyDown: handleDragKeyDown,
    getDropPosition,
  } = useSubtaskDragReorder({
    items: activeList,
    disabled: !canDragReorder,
    onReorder: handleReorder,
  });

  const handleEditAdd = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    const added = createSubtaskItem(trimmed, editingSubtasks.length);
    onEditingSubtasksChange(reindexSubtasks([...editingSubtasks, added]));
    setNewSubtaskTitle('');
  };

  const handleEditToggle = (subtaskId: string) => {
    onEditingSubtasksChange(toggleSubtaskAndReorder(editingSubtasks, subtaskId));
  };

  const handleEditTitleChange = (subtaskId: string, value: string) => {
    const now = new Date().toISOString();
    onEditingSubtasksChange(
      editingSubtasks.map((item) =>
        item.id === subtaskId ? { ...item, title: value, updatedAt: now } : item,
      ),
    );
  };

  const handleEditDelete = (subtaskId: string) => {
    onEditingSubtasksChange(
      reindexSubtasks(editingSubtasks.filter((item) => item.id !== subtaskId)),
    );
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleEditAdd();
    }
  };

  return (
    <section aria-label={t('subtasks.sectionLabel')} className="task-subtasks-section pt-1">
      <div className="flex items-center justify-between gap-2 mb-2">
        <label
          htmlFor={isEditing ? 'task-detail-subtask-input' : undefined}
          className="text-sm font-medium text-muted-foreground flex items-center"
        >
          <ListTodo className="w-4 h-4 mr-2" />
          {t('subtasks.sectionLabel')}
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
            {progress.allCompleted && <span>{t('subtasks.allCompleted')}</span>}
          </span>
        )}
      </div>

      {progress.total > 0 && (
        <div
          role="progressbar"
          aria-label={t('subtasks.progressAriaLabel')}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.completed}
          className="task-subtasks-progress-track mb-3 mx-auto h-1.5 w-[95%] overflow-hidden rounded-full bg-muted"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              progress.allCompleted ? 'bg-emerald-500' : 'bg-primary'
            }`}
            style={{ width: `${progress.percentage}%` }}
          />
        </div>
      )}

      {activeList.length > 0 ? (
        <ul className={`space-y-1.5 ${isEditing ? 'mb-2.5' : ''}`} aria-label={t('subtasks.listAriaLabel')}>
          {activeList.map((subtask, index) => {
            const isDragging = draggingId === subtask.id;
            const dropPos = getDropPosition(index);
            const itemLabel = subtask.title || t('subtasks.itemFallback', { index: index + 1 });
            return (
              <li
                key={subtask.id}
                ref={setRowRef(subtask.id)}
                data-dragging={isDragging ? 'true' : undefined}
                data-drop-target={dropPos ?? undefined}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                  isDragging
                    ? 'border-primary/60 bg-accent/40 opacity-75'
                    : 'border-border/60 bg-background/70 hover:border-border'
                } ${
                  dropPos === 'before'
                    ? 'border-t-2 border-t-primary'
                    : dropPos === 'after'
                      ? 'border-b-2 border-b-primary'
                      : ''
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={subtask.completed}
                  disabled={!isEditing && (taskCompleted || isMutating)}
                  aria-label={
                    subtask.completed
                      ? t('subtasks.uncheckAria', { title: itemLabel })
                      : t('subtasks.checkAria', { title: itemLabel })
                  }
                  onClick={() => {
                    if (isEditing) {
                      handleEditToggle(subtask.id);
                    } else {
                      handleReadToggle(subtask.id);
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
                      aria-label={t('subtasks.editAria', { title: itemLabel })}
                      placeholder={t('subtasks.editPlaceholder')}
                      maxLength={MAX_SUBTASK_TITLE_LENGTH}
                      className={`min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 text-sm focus:bg-background focus:outline-none focus:ring-1 focus:ring-primary ${
                        subtask.completed ? 'line-through text-muted-foreground' : 'text-foreground'
                      }`}
                    />

                    <div className="flex flex-shrink-0 items-center gap-0.5">
                      <button
                        ref={setHandleRef(subtask.id)}
                        type="button"
                        disabled={activeList.length < 2}
                        onPointerDown={handlePointerDown(subtask.id, index)}
                        onKeyDown={handleDragKeyDown(subtask.id, index)}
                        aria-label={t('subtasks.dragAria', { title: itemLabel })}
                        title={t('subtasks.dragTooltip')}
                        style={{ touchAction: 'none' }}
                        className="subtask-drag-handle rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-grab active:cursor-grabbing disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditDelete(subtask.id)}
                        aria-label={t('subtasks.deleteAria', { title: itemLabel })}
                        title={t('subtasks.deleteTooltip')}
                        className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={taskCompleted || isMutating}
                      onClick={() => handleReadToggle(subtask.id)}
                      className={`task-detail-text flex-1 text-left text-sm transition-colors disabled:opacity-60 ${
                        subtask.completed
                          ? 'line-through text-muted-foreground'
                          : 'text-foreground'
                      }`}
                    >
                      {subtask.title}
                    </button>

                    {!taskCompleted && (
                      <button
                        ref={setHandleRef(subtask.id)}
                        type="button"
                        disabled={isMutating || activeList.length < 2}
                        onPointerDown={handlePointerDown(subtask.id, index)}
                        onKeyDown={handleDragKeyDown(subtask.id, index)}
                        aria-label={t('subtasks.dragAria', { title: itemLabel })}
                        title={t('subtasks.dragTooltip')}
                        style={{ touchAction: 'none' }}
                        className="subtask-drag-handle flex-shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-grab active:cursor-grabbing disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        !isEditing && (
          <p className="text-sm text-muted-foreground italic">{t('subtasks.empty')}</p>
        )
      )}

      {isEditing && (
        <div className="flex items-center gap-2">
          <input
            id="task-detail-subtask-input"
            type="text"
            value={newSubtaskTitle}
            onChange={(e) => setNewSubtaskTitle(e.target.value)}
            onKeyDown={handleInputKeyDown}
            aria-label={t('subtasks.addAria')}
            placeholder={t('subtasks.addPlaceholder')}
            maxLength={MAX_SUBTASK_TITLE_LENGTH}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
          />
          <button
            type="button"
            disabled={!newSubtaskTitle.trim()}
            onClick={handleEditAdd}
            aria-label={t('subtasks.confirmAddAria')}
            title={t('subtasks.addAria')}
            className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('common.add')}</span>
          </button>
        </div>
      )}
    </section>
  );
}
