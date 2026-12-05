import { useI18n } from '../i18n';
import React, { useEffect, useRef, useState, type RefObject } from 'react';
import { CheckCircle, Circle } from '../ui/icons';
import { Overlay } from '../ui/Overlay';
import type { Subtask } from '../types';
import {
  getSubtaskProgress,
  sortSubtasks,
  toggleSubtaskAndReorder,
} from '../utils/subtasks';

interface SubtaskPopoverProps {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement>;
  returnFocus?: RefObject<HTMLElement>;
  taskId: string;
  taskTitle: string;
  subtasks?: Subtask[];
  readOnly?: boolean;
  onUpdateSubtasks?: (nextSubtasks: Subtask[]) => Promise<boolean>;
  id?: string;
}

export default function SubtaskPopover({
  open,
  onClose,
  anchor,
  returnFocus,
  taskId,
  taskTitle,
  subtasks,
  readOnly = false,
  onUpdateSubtasks,
  id,
}: SubtaskPopoverProps) {
  const { t } = useI18n();
  const [items, setItems] = useState<Subtask[]>(() => sortSubtasks(subtasks));
  const [isMutating, setIsMutating] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const mutatingRef = useRef(false);
  const mountedRef = useRef(true);
  const activeTaskIdRef = useRef(taskId);
  activeTaskIdRef.current = taskId;
  const latestSubtasksRef = useRef(subtasks);
  latestSubtasksRef.current = subtasks;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    mutatingRef.current = false;
    setIsMutating(false);
    setItems(sortSubtasks(latestSubtasksRef.current));
  }, [taskId]);

  useEffect(() => {
    if (mutatingRef.current) return;
    setItems(sortSubtasks(subtasks));
  }, [subtasks]);

  useEffect(() => {
    if (!open) return;

    const handleScroll = (event: Event) => {
      if (event.target instanceof Node && contentRef.current?.contains(event.target)) {
        return;
      }
      onClose();
    };

    const handleBlur = () => {
      onClose();
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [open, onClose]);

  const progress = getSubtaskProgress(items);

  const handleToggle = async (subtaskId: string) => {
    if (readOnly || !onUpdateSubtasks || mutatingRef.current) return;
    const requestTaskId = activeTaskIdRef.current;
    const initialSubtasks = latestSubtasksRef.current;
    const previous = items;
    const next = toggleSubtaskAndReorder(previous, subtaskId);

    mutatingRef.current = true;
    setIsMutating(true);
    setItems(next);

    try {
      const ok = await onUpdateSubtasks(next);
      if (!mountedRef.current || activeTaskIdRef.current !== requestTaskId) return;
      if (!ok) {
        setItems(previous);
      } else if (latestSubtasksRef.current !== initialSubtasks) {
        setItems(sortSubtasks(latestSubtasksRef.current));
      }
    } catch {
      if (!mountedRef.current || activeTaskIdRef.current !== requestTaskId) return;
      setItems(previous);
    } finally {
      if (mountedRef.current && activeTaskIdRef.current === requestTaskId) {
        mutatingRef.current = false;
        setIsMutating(false);
      }
    }
  };

  return (
    <Overlay
      label={t('subtasks.popoverLabel', { title: taskTitle })}
      open={open}
      onClose={onClose}
      returnFocus={returnFocus ?? anchor}
      anchor={anchor}
      overlayClassName="ui-overlay--popover"
      dialogClassName="ui-overlay-dialog--subtasks"
    >
      <div
        ref={contentRef}
        id={id}
        className="subtask-popover p-2.5 flex flex-col gap-2 text-foreground"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-foreground">
            {t('subtasks.sectionLabel')}
          </span>
          <div className="flex items-center gap-1.5">
            {readOnly && (
              <span className="text-[10px] text-muted-foreground">{t('common.readOnly')}</span>
            )}
            <span
              className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                progress.allCompleted
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {progress.completed}/{progress.total}
            </span>
          </div>
        </div>

        <ul
          className="subtask-popover-list max-h-60 overflow-y-auto space-y-1 pr-0.5"
          aria-label={t('subtasks.quickListAriaLabel')}
        >
          {items.map((subtask, index) => (
            <li key={subtask.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={subtask.completed}
                aria-disabled={readOnly || isMutating || undefined}
                disabled={readOnly || isMutating}
                aria-label={
                  readOnly
                    ? t('subtasks.readOnlyAria', { title: subtask.title || t('subtasks.itemFallback', { index: index + 1 }) })
                    : subtask.completed
                      ? t('subtasks.uncheckAria', { title: subtask.title || t('subtasks.itemFallback', { index: index + 1 }) })
                      : t('subtasks.checkAria', { title: subtask.title || t('subtasks.itemFallback', { index: index + 1 }) })
                }
                onClick={(e) => {
                  e.stopPropagation();
                  void handleToggle(subtask.id);
                }}
                className={`subtask-popover-item flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                  readOnly
                    ? 'cursor-default opacity-80'
                    : 'hover:bg-accent/70 cursor-pointer disabled:opacity-55'
                }`}
              >
                <span
                  className={`mt-0.5 flex-shrink-0 ${
                    subtask.completed
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-muted-foreground'
                  }`}
                >
                  {subtask.completed ? (
                    <CheckCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Circle className="w-3.5 h-3.5" />
                  )}
                </span>
                <span
                  className={`min-w-0 flex-1 break-words leading-snug ${
                    subtask.completed
                      ? 'line-through text-muted-foreground'
                      : 'text-foreground'
                  }`}
                >
                  {subtask.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Overlay>
  );
}
