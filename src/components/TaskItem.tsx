import { formatLocalizedDate, useI18n } from '../i18n';
import { Surface } from '../ui/Surface';
import { Overlay } from '../ui/Overlay';
import React, { useState, useRef, useEffect, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  Calendar,
  Check,
  Clock,
  Edit3,
  Trash2,
  Save,
  X,
  Flag,
  CheckCircle2,
  Circle,
  AlertTriangle,
  Type,
  FileText,
  ListTodo,
  Repeat,
  Pin
} from '../ui/icons';
import type { Task, Priority, UpdateTaskRequest } from '../types';
import { useTaskStore } from '../store/taskStore';
import DeleteConfirmDialog from './DeleteConfirmDialog';
import DueDateDialog from './DueDateDialog';
import SubtaskPopover from './SubtaskPopover';
import AutosizeTextarea from './AutosizeTextarea';
import { IsoPushPin } from './icons/IsoPushPin';
import { useShallow } from 'zustand/react/shallow';
import { getSubtaskProgress, normalizeSubtasks } from '../utils/subtasks';
import {
  getPriorityLabel,
  getPrioritySurfaceClass,
  getPriorityTextClass,
} from '../utils/priorityStyles';
import { isTaskDueToday, isTaskOverdue, parseDueDate } from '../utils/dueDate';

interface TaskItemProps {
  task: Task;
}

const TaskItem = React.memo(function TaskItem({ task }: TaskItemProps) {
  const { dateLocale, resolvedLanguage, t } = useI18n();
  const navigate = useNavigate();
  const { toggleTaskComplete, deleteTask, updateTask, editingTaskId, setEditingTaskId, clockTick } = useTaskStore(
    useShallow((state) => ({
      toggleTaskComplete: state.toggleTaskComplete,
      deleteTask: state.deleteTask,
      updateTask: state.updateTask,
      editingTaskId: state.editingTaskId,
      setEditingTaskId: state.setEditingTaskId,
      clockTick: state.clockTick,
    }))
  );
  void clockTick;
  const [isHovered, setIsHovered] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const completionPending = useRef(false);
  const isEditing = editingTaskId === task.id;
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description || '');
  const [editPriority, setEditPriority] = useState<Priority>(task.priority);
  const [editDueDate, setEditDueDate] = useState(task.dueDate || '');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showQuickDatePicker, setShowQuickDatePicker] = useState(false);
  const [showPriorityMenu, setShowPriorityMenu] = useState(false);
  const [showSubtaskPopover, setShowSubtaskPopover] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const datePickerBtnRef = useRef<HTMLButtonElement>(null);
  const quickDueDateBtnRef = useRef<HTMLButtonElement>(null);
  const priorityBtnRef = useRef<HTMLButtonElement>(null);
  const subtaskBtnRef = useRef<HTMLButtonElement>(null);
  const priorityMenuRef = useRef<HTMLDivElement>(null);
  const datePickerId = useId();
  const quickDatePickerId = useId();
  const priorityMenuId = useId();
  const subtaskPopoverId = useId();

  // Reset editing state when this task is no longer being edited
  useEffect(() => {
    if (!isEditing) {
      setShowDatePicker(false);
      setEditTitle(task.title);
      setEditDescription(task.description || '');
      setEditPriority(task.priority);
      setEditDueDate(task.dueDate || '');
    } else {
      setShowPriorityMenu(false);
      setShowQuickDatePicker(false);
      setShowSubtaskPopover(false);
    }
  }, [isEditing, task.title, task.description, task.priority, task.dueDate]);

  useEffect(() => {
    if (task.completed) {
      setShowPriorityMenu(false);
      setShowQuickDatePicker(false);
    }
  }, [task.completed]);

  useEffect(() => {
    if (!showPriorityMenu) return;

    const handleScroll = (event: Event) => {
      if (event.target instanceof Node && priorityMenuRef.current?.contains(event.target)) {
        return;
      }
      setShowPriorityMenu(false);
    };

    const handleBlur = () => {
      setShowPriorityMenu(false);
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [showPriorityMenu]);

  const handleToggleComplete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (completionPending.current) return;
    completionPending.current = true;
    setIsCompleting(true);
    try { await toggleTaskComplete(task.id); }
    finally { completionPending.current = false; setIsCompleting(false); }
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Close any other editing task and start editing this one
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setEditPriority(task.priority);
    setEditDueDate(task.dueDate || '');
    setShowDatePicker(false);
  };

  const handleSave = async (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    if (!editTitle.trim()) return;

    setIsSaving(true);
    const request: UpdateTaskRequest = {
      title: editTitle.trim(),
      description: editDescription.trim() || undefined,
      priority: editPriority,
      dueDate: editDueDate || undefined,
      clearDueDate: !editDueDate && Boolean(task.dueDate),
    };

    try {
      await updateTask(task.id, request);
      setEditingTaskId(null);
    } catch (error) {
      console.error('Update task error:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTaskId(null);
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setEditPriority(task.priority);
    setEditDueDate(task.dueDate || '');
    setShowDatePicker(false);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowDeleteDialog(true);
  };

  const handleTogglePin = (e: React.MouseEvent) => {
    e.stopPropagation();
    void updateTask(task.id, { isPinned: !task.isPinned });
  };

  const handleDeleteConfirm = async () => {
    try {
      await deleteTask(task.id);
      setShowDeleteDialog(false);
    } catch (error) {
      console.error('Delete task error:', error);
      setShowDeleteDialog(false);
    }
  };

  const now = new Date();
  const isOverdue = isTaskOverdue(task, now);
  const isDueToday = isTaskDueToday(task, now);
  const descriptionSummary = task.description ? task.description.replace(/[\r\n]+/g, ' ').trim() : '';
  const subtaskProgress = getSubtaskProgress(task.subtasks);

  useEffect(() => {
    if (subtaskProgress.total === 0) {
      setShowSubtaskPopover(false);
    }
  }, [subtaskProgress.total]);

  const formatDueDate = (dueDate: string | undefined) => {
    if (!dueDate) return t('task.dueNotSet');
    try {
      const date = parseDueDate(dueDate)?.date ?? new Date(dueDate);
      if (isNaN(date.getTime())) return t('task.invalidDate');
      const distance = formatDistanceToNow(date, { addSuffix: true, locale: dateLocale });
      return resolvedLanguage === 'zh-CN' ? distance.replace(t('date.about'), t('date.aboutShort')) : distance;
    } catch {
      return t('task.invalidDate');
    }
  };

  return (
    <>
    <Surface
      className={`
        group relative p-2 rounded-lg border transition-all duration-200 cursor-pointer task-card ${isEditing ? 'is-editing' : ''}
        ${task.completed
          ? 'bg-gradient-to-r from-emerald-50/80 to-green-50/80 border-emerald-200/60 shadow-inner completed'
          : isOverdue
            ? 'bg-red-50 border-red-200 hover:bg-red-100'
            : isDueToday
              ? 'bg-blue-50 border-blue-200 hover:bg-blue-100'
              : 'bg-card border-border hover:bg-accent hover:border-accent-foreground/20'
        }
        ${isHovered ? 'shadow-lg' : 'shadow-sm'}
      `}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={(e) => {
        // 防止点击按钮时触发卡片点击
        if (isEditing || (e.target as HTMLElement).closest('button')) {
          return;
        }
        // Opening a detail ends the previous inline edit without saving its draft.
        setEditingTaskId(null);
        navigate(`/task/${task.id}`);
      }}
      title={t('task.clickToView')}
    >
      <div className="flex items-start space-x-3">
        {/* 完成状态按钮 */}
        <button
          onClick={handleToggleComplete}
          disabled={isCompleting}
          aria-busy={isCompleting}
          aria-label={task.completed ? t('task.markIncomplete', { title: task.title }) : t('task.markComplete', { title: task.title })}
          className={`
            task-completion-button flex-shrink-0 transition-colors
            ${task.completed
              ? 'text-emerald-600 hover:text-emerald-700'
              : 'text-muted-foreground hover:text-primary'
            }
          `}
        >
          {task.completed ? (
            <CheckCircle2 size={22} />
          ) : (
            <Circle size={22} />
          )}
        </button>

        {/* 待办内容 */}
        <div className="flex-1 min-w-0">
          {isEditing ? (
            /* 编辑模式 */
            <div className="task-edit-form flex flex-col">
              <div className="space-y-3">
                {/* 标题编辑 */}
                <div className="relative">
                  <Type className="pointer-events-none absolute left-3 top-3 z-[1] w-4 h-4 text-muted-foreground" />
                  <AutosizeTextarea
                    aria-label={t('task.titleLabel')}
                    rows={1}
                    wrap="soft"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value.replace(/[\r\n]+/g, ' '))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        if (!e.shiftKey && editTitle.trim() && !isSaving) {
                          void handleSave(e);
                        }
                      }
                    }}
                    maxHeight={180}
                    resetKey={`${task.id}:${isEditing}`}
                    className="task-title-input task-detail-text w-full pl-9 pr-3 py-2 font-medium bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                    placeholder={t('task.titleLabel')}
                    maxLength={100}
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>

                {/* 描述编辑 */}
                <div className="relative">
                  <FileText className="pointer-events-none absolute left-3 top-3 z-[1] w-4 h-4 text-muted-foreground" />
                  <AutosizeTextarea
                    aria-label={t('task.descriptionLabel')}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    wrap="soft"
                    resizable
                    minHeight={64}
                    resetKey={`${task.id}:${isEditing}`}
                    resizeHandleLabel={t('task.resizeDescriptionLabel')}
                    className="task-description-input task-detail-text w-full pl-9 pr-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent min-h-16 max-h-[40vh]"
                    placeholder={t('task.descriptionLabel')}
                    rows={2}
                    maxLength={500}
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>

                {/* 优先级和日期编辑 */}
                <div className="flex flex-wrap items-center gap-4">
                  {/* 优先级选择 */}
                  <div className="flex items-center space-x-2">
                    <Flag className="w-4 h-4 text-muted-foreground" />
                    <div className="flex space-x-1">
                      {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditPriority(p);
                          }}
                          className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${editPriority === p ? `${getPrioritySurfaceClass(p)} ${getPriorityTextClass(p)}` : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}
                        >
                          {getPriorityLabel(p)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 日期选择 */}
                  <div className="relative">
                    <button
                      ref={datePickerBtnRef}
                      aria-expanded={showDatePicker}
                      aria-haspopup="dialog"
                      aria-controls={showDatePicker ? datePickerId : undefined}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowDatePicker(!showDatePicker);
                      }}
                      className="px-2 py-1 text-xs bg-background border border-border rounded hover:bg-muted transition-colors flex items-center space-x-1"
                    >
                      <Calendar className="w-3 h-3" />
                      <span>{editDueDate ? formatLocalizedDate(new Date(editDueDate), resolvedLanguage) : t('task.setDueDate')}</span>
                    </button>

                    <DueDateDialog open={showDatePicker} id={datePickerId} value={editDueDate} returnFocus={datePickerBtnRef}
                        onCancel={() => setShowDatePicker(false)}
                        onClear={() => { setEditDueDate(''); setShowDatePicker(false); }}
                        onConfirm={value => { setEditDueDate(value); setShowDatePicker(false); }} />
                  </div>
                </div>
              </div>

              {/* 编辑操作按钮 */}
              <div className="flex justify-end items-center space-x-1 pt-2">
                <button onClick={handleCancel} className="p-2 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors" title={t('task.cancelEdit')}>
                  <X className="w-4 h-4" />
                </button>
                <button onClick={handleSave} disabled={!editTitle.trim() || isSaving} className="p-2 rounded text-muted-foreground hover:text-green-600 hover:bg-green-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors" title={t('task.saveChanges')}>
                  {isSaving ? <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin"></div> : <Save className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ) : (
            /* 显示模式 */
            <div className="task-card-summary">
              {/* 上半部分: 标题和右侧信息 */}
              <div className="task-card-top min-h-7 flex items-center justify-between">
                <div className="flex-1 min-w-0 flex items-center gap-1.5">
                  <h3
                    className={`
                      flex-1 min-w-0 text-base font-medium leading-6 transition-colors duration-200
                      whitespace-nowrap overflow-hidden text-ellipsis
                      ${task.completed
                        ? 'line-through text-emerald-700/80 decoration-emerald-400 decoration-2'
                        : 'text-foreground'
                      }
                    `}>
                    {task.title}
                  </h3>
                </div>

                {/* 右侧信息区域 */}
                <div className="task-card-top-right ml-4 flex-shrink-0 flex items-center space-x-2">
                  {/* 完成状态指示器 */}
                  {task.completed && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200 shadow-sm">
                      {t('task.completedBadge')}
                    </span>
                  )}

                  {/* 优先级标识（未完成待办可点击快速修改） */}
                  {!task.completed && task.priority && (
                    <button
                      ref={priorityBtnRef}
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={showPriorityMenu}
                      aria-controls={showPriorityMenu ? priorityMenuId : undefined}
                      aria-label={t('task.priorityAriaLabel', { priority: getPriorityLabel(task.priority) })}
                      title={t('task.priorityTooltip')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowPriorityMenu((open) => !open);
                      }}
                      className={`
                        task-card-priority flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium border transition-all duration-200
                        ${getPrioritySurfaceClass(task.priority)}
                      `}
                    >
                      <Flag className={`w-4 h-4 ${getPriorityTextClass(task.priority)}`} />
                      <span className={getPriorityTextClass(task.priority)}>
                        {getPriorityLabel(task.priority)}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {descriptionSummary && (
                <p className="task-card-description text-muted-foreground" title={task.description}>
                  {descriptionSummary}
                </p>
              )}

              {/* 下半部分: 底部信息 */}
              <div className="task-card-bottom flex items-center justify-between gap-2">
                <div className="task-card-metadata flex items-center gap-2 text-xs text-muted-foreground">
                  {/* 截止日期（未完成可点击快速编辑，已完成只读） */}
                  {task.dueDate && (
                    !task.completed ? (
                      <button
                        ref={quickDueDateBtnRef}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowQuickDatePicker(true);
                        }}
                        aria-label={t('task.editDueDateAria', { date: formatDueDate(task.dueDate) })}
                        aria-haspopup="dialog"
                        aria-expanded={showQuickDatePicker}
                        aria-controls={showQuickDatePicker ? quickDatePickerId : undefined}
                        title={t('task.editDueDateTooltip')}
                        className={`
                          task-card-meta-item task-card-due-button flex items-center space-x-1 transition-colors
                          ${isOverdue
                            ? 'text-red-500'
                            : isDueToday
                              ? 'text-blue-500'
                              : 'text-muted-foreground'
                          }
                        `}
                      >
                        {isOverdue ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Calendar className="w-3 h-3" />
                        )}
                        <span>{t('task.dueLabel', { date: formatDueDate(task.dueDate) })}</span>
                      </button>
                    ) : (
                      <div className="task-card-meta-item task-card-due-static flex items-center space-x-1 text-muted-foreground" title={t('task.dueLabel', { date: formatDueDate(task.dueDate) })}>
                        <Calendar className="w-3 h-3" />
                        <span>{t('task.dueLabel', { date: formatDueDate(task.dueDate) })}</span>
                      </div>
                    )
                  )}

                  {/* 循环任务标识 */}
                  {task.recurrence && (
                    <div className="task-card-meta-item task-card-recurrence flex items-center space-x-1 text-purple-500" title={t('task.recurrenceTooltip')}>
                      <Repeat className="w-3 h-3" />
                      <span>{task.recurrence.type === 'day' ? t('task.repeatDaily') : task.recurrence.type === 'week' ? t('task.repeatWeekly') : t('task.repeatMonthly')}</span>
                    </div>
                  )}

                  {/* 子任务进度徽章（点击弹出子任务小气泡，不展开列表以维持固定行高 ROW = 95px） */}
                  {subtaskProgress.total > 0 && (
                    <button
                      ref={subtaskBtnRef}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowSubtaskPopover((open) => !open);
                      }}
                      aria-haspopup="dialog"
                      aria-expanded={showSubtaskPopover}
                      aria-controls={showSubtaskPopover ? subtaskPopoverId : undefined}
                      className={`task-card-meta-item task-card-subtasks-badge flex items-center gap-1 ${
                        subtaskProgress.allCompleted ? 'is-complete' : ''
                      }`}
                      aria-label={t(subtaskProgress.allCompleted ? 'task.subtasksProgressAllCompletedAria' : 'task.subtasksProgressAria', {
                        completed: subtaskProgress.completed, total: subtaskProgress.total,
                      })}
                      title={t('task.subtasksProgressTooltip', { completed: subtaskProgress.completed, total: subtaskProgress.total })}
                    >
                      <ListTodo className="w-3 h-3" />
                      <span>{subtaskProgress.completed}/{subtaskProgress.total}</span>
                    </button>
                  )}

                  {/* 未设置截止日期时展示创建时间与快速设截止按钮 */}
                  {!task.dueDate && (
                    <div className="task-card-meta-item task-created-at flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>{t('task.createdAtPrefix', { date: formatDueDate(task.createdAt) })}</span>
                    </div>
                  )}

                  {/* 无截止日期时的快速设置按钮（hover / focus-within 时显现） */}
                  {!task.completed && !task.dueDate && (
                    <button
                      ref={quickDueDateBtnRef}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowQuickDatePicker(true);
                      }}
                      aria-label={t('task.quickSetDue')}
                      aria-haspopup="dialog"
                      aria-expanded={showQuickDatePicker}
                      aria-controls={showQuickDatePicker ? quickDatePickerId : undefined}
                      title={t('task.quickSetDueTooltip')}
                      className={`
                        task-card-meta-item task-card-due-button task-card-due-add flex items-center space-x-1 transition-opacity duration-200
                        group-hover:opacity-100 group-hover:pointer-events-auto
                        group-focus-within:opacity-100 group-focus-within:pointer-events-auto
                        focus:opacity-100 focus:pointer-events-auto
                        ${isHovered || showQuickDatePicker ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}
                      `}
                    >
                      <Calendar className="w-3 h-3" />
                      <span>{t('task.quickSetDue')}</span>
                    </button>
                  )}
                </div>

                {/* 操作按钮 */}
                <div className={`
                  flex items-center space-x-1 transition-opacity duration-200
                  group-focus-within:opacity-100 group-focus-within:pointer-events-auto
                  ${isHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}
                `}>
                  {!task.isPinned && (
                    <button
                      type="button"
                      onClick={handleTogglePin}
                      className="task-card-action p-2 rounded text-muted-foreground hover:text-primary hover:bg-accent transition-colors"
                      title={t('task.pinTask')}
                      aria-label={t('task.pinTask')}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    onClick={handleEdit}
                    className="task-card-action p-2 rounded text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                    title={t('task.editTask')}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(e);
                    }}
                    className="task-card-action p-2 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    title={t('task.deleteTask')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {task.isPinned && !isEditing && (
        <button type="button" onClick={handleTogglePin}
          className="task-corner-pin focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          title={t('task.unpinTask')} aria-label={t('task.unpinTask')}>
          <IsoPushPin className="task-pin-icon" size={40} color={task.priority === 'high' ? 'red' : task.priority === 'medium' ? 'yellow' : 'green'} />
        </button>
      )}
    </Surface>
      {/* Priority Quick-Switch Popover */}
      <Overlay
        label={t('task.changePriority')}
        open={showPriorityMenu && !task.completed && !isEditing}
        onClose={() => setShowPriorityMenu(false)}
        returnFocus={priorityBtnRef}
        anchor={priorityBtnRef}
        overlayClassName="ui-overlay--popover"
        dialogClassName="ui-overlay-dialog--priority"
      >
        <div
          ref={priorityMenuRef}
          id={priorityMenuId}
          role="menu"
          aria-label={t('task.selectPriority')}
          className="task-priority-menu p-1.5 flex flex-col gap-1"
        >
          {(['high', 'medium', 'low'] as Priority[]).map((p) => {
            const active = task.priority === p;
            return (
              <button
                key={p}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowPriorityMenu(false);
                  if (p !== task.priority) {
                    void updateTask(task.id, { priority: p });
                  }
                }}
                className={`task-priority-option flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  active
                    ? `${getPrioritySurfaceClass(p)} ${getPriorityTextClass(p)}`
                    : 'text-foreground hover:bg-accent'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Flag className={`w-3.5 h-3.5 ${getPriorityTextClass(p)}`} />
                  <span>{getPriorityLabel(p)}</span>
                </span>
                {active && <Check className={`w-3.5 h-3.5 ${getPriorityTextClass(p)}`} />}
              </button>
            );
          })}
        </div>
      </Overlay>

      {/* Subtask Quick-Toggle Popover */}
      <SubtaskPopover
        open={showSubtaskPopover && subtaskProgress.total > 0 && !isEditing}
        onClose={() => setShowSubtaskPopover(false)}
        anchor={subtaskBtnRef}
        returnFocus={subtaskBtnRef}
        id={subtaskPopoverId}
        taskId={task.id}
        taskTitle={task.title}
        subtasks={task.subtasks}
        readOnly={task.completed}
        onUpdateSubtasks={async (nextSubtasks) => {
          const result = await updateTask(task.id, { subtasks: normalizeSubtasks(nextSubtasks) });
          return result !== false;
        }}
      />

      {/* Quick Due Date Dialog */}
      <DueDateDialog
        open={showQuickDatePicker && !task.completed && !isEditing}
        id={quickDatePickerId}
        value={task.dueDate || ''}
        returnFocus={quickDueDateBtnRef}
        onCancel={() => setShowQuickDatePicker(false)}
        onClear={() => {
          setShowQuickDatePicker(false);
          if (task.dueDate) {
            void updateTask(task.id, { dueDate: undefined, clearDueDate: true });
          }
        }}
        onConfirm={(value) => {
          setShowQuickDatePicker(false);
          void updateTask(task.id, { dueDate: value });
        }}
      />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        isOpen={showDeleteDialog}
        task={task}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </>
  );
});

export default TaskItem;
