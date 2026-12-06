import { useI18n } from '../i18n';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { CheckCircle, Circle } from '../ui/icons';
import { Overlay } from '../ui/Overlay';
import { Surface } from '../ui/Surface';
import type { Subtask } from '../types';
import {
  getSubtaskProgress,
  sortSubtasks,
  toggleSubtaskAndReorder,
} from '../utils/subtasks';

interface SubtaskPopoverProps {
  open: boolean;
  inline?: boolean;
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
  inline = false,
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
  const label = t('subtasks.popoverLabel', { title: taskTitle });
  const [items, setItems] = useState<Subtask[]>(() => sortSubtasks(subtasks));
  const [isMutating, setIsMutating] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<object | null>(null);
  const activeTaskIdRef = useRef(taskId);
  activeTaskIdRef.current = taskId;
  const latestSubtasksRef = useRef(subtasks);
  latestSubtasksRef.current = subtasks;

  useEffect(() => {
    return () => {
      requestRef.current = null;
    };
  }, [taskId]);

  useEffect(() => {
    setIsMutating(false);
    setItems(sortSubtasks(latestSubtasksRef.current));
  }, [taskId]);

  useEffect(() => {
    if (requestRef.current) return;
    setItems(sortSubtasks(subtasks));
  }, [subtasks]);

  useLayoutEffect(() => {
    if (open && inline) contentRef.current?.focus({ preventScroll: true });
  }, [open, inline, taskId]);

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
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && !contentRef.current?.contains(target) && !anchor.current?.contains(target)) {
        onClose();
      }
    };

    if (inline) document.addEventListener('click', handleOutsideClick, true);
    else window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      if (inline) document.removeEventListener('click', handleOutsideClick, true);
      else window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [open, inline, onClose, anchor]);

  const progress = getSubtaskProgress(items);

  const handleToggle = async (subtaskId: string) => {
    if (readOnly || !onUpdateSubtasks || requestRef.current) return;
    const request = {};
    const requestTaskId = activeTaskIdRef.current;
    const initialSubtasks = latestSubtasksRef.current;
    const previous = items;
    const next = toggleSubtaskAndReorder(previous, subtaskId);

    const isCurrentRequest = () => requestRef.current === request && activeTaskIdRef.current === requestTaskId;
    requestRef.current = request;
    setIsMutating(true);
    setItems(next);

    let ok = false;
    try {
      ok = await onUpdateSubtasks(next);
    } catch {
      // Restore the latest confirmed list on a failed save.
    } finally {
      if (isCurrentRequest()) {
        requestRef.current = null;
        setItems(latestSubtasksRef.current !== initialSubtasks
          ? sortSubtasks(latestSubtasksRef.current)
          : ok ? next : previous);
        setIsMutating(false);
      }
    }
  };

  const content = (
    <div
      ref={inline ? undefined : contentRef}
      id={inline ? undefined : id}
      className="subtask-popover p-2.5 flex flex-col gap-2"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-semibold">
          {t('subtasks.sectionLabel')}
        </span>
        <div className="flex items-center gap-1.5">
          {readOnly && (
            <span className="text-[10px] opacity-80">{t('common.readOnly')}</span>
          )}
          <span
            className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
              progress.allCompleted
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'subtask-popover-progress'
            }`}
          >
            {progress.completed}/{progress.total}
          </span>
        </div>
      </div>

      <ul
        className={`subtask-popover-list space-y-1 pr-0.5${inline ? '' : ' max-h-60 overflow-y-auto'}`}
        aria-label={t('subtasks.quickListAriaLabel')}
      >
        {items.map((subtask, index) => (
          <li key={subtask.id} className="subtask-popover-item flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs">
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
              className={`-m-1 inline-flex shrink-0 rounded-full p-1 transition-colors disabled:cursor-default disabled:opacity-55 ${
                subtask.completed ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-80 hover:opacity-100'
              }`}
            >
              {subtask.completed ? <CheckCircle className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
            </button>
            <span className={`subtask-popover-title min-w-0 flex-1 leading-snug${subtask.completed ? ' line-through opacity-70' : ''}`}>
              {subtask.title}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

  if (inline) {
    return open && (
      <Surface role="dialog" material="solid" htmlRole="dialog" aria-label={label} tabIndex={-1}
        className="zen-subtask-popover subtask-popover-size" elementRef={contentRef} id={id}>
        {content}
      </Surface>
    );
  }

  return (
    <Overlay
      label={label}
      open={open}
      onClose={onClose}
      returnFocus={returnFocus ?? anchor}
      anchor={anchor}
      overlayClassName="ui-overlay--popover"
      dialogClassName="ui-overlay-dialog--subtasks subtask-popover-size"
    >
      {content}
    </Overlay>
  );
}
