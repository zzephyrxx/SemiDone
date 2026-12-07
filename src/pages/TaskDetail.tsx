import { formatLocalizedDate, formatLocalizedDateTime, formatShortDateTime, useI18n } from '../i18n';
import { Surface } from '../ui/Surface';
import React, { useCallback, useContext, useState, useEffect, useId, useRef } from 'react';
import {
  UNSAFE_DataRouterContext,
  useBlocker,
  useParams,
  useNavigate,
  type Blocker,
} from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Edit3, Save, Trash2, Calendar, Flag, Type, AlignLeft, Clock, CheckCircle, Circle, Repeat, Clock12, Info } from '../ui/icons';
import { useTaskStore } from '../store/taskStore';
import { useSyncStore } from '../store/syncStore';
import ConfirmDialog from '../components/ConfirmDialog';
import DeleteConfirmDialog from '../components/DeleteConfirmDialog';
import RecurrenceEditor from '../components/RecurrenceEditor';
import DueDateDialog from '../components/DueDateDialog';
import TaskAttachmentsSection from '../components/TaskAttachmentsSection';
import TaskSubtasksSection from '../components/TaskSubtasksSection';
import AutosizeTextarea from '../components/AutosizeTextarea';
import type { Task, Priority, UpdateTaskRequest, Attachment, RecurrenceRule, Subtask } from '../types';
import { api } from '../api/tauri';
import { formatRecurrenceText } from '../utils/recurrence';
import { normalizeSubtasks, sortSubtasks } from '../utils/subtasks';
import { hasTaskDetailChanges } from '../utils/taskDetailDirty';
import { getPriorityBadgeClass, getPriorityLabel } from '../utils/priorityStyles';
import { getTaskDueStatus, parseDueDate } from '../utils/dueDate';

function NavigationBlockerBridge({
  shouldBlockRef,
  bypassBlockerRef,
  onBlockerChange,
}: {
  shouldBlockRef: React.MutableRefObject<boolean>;
  bypassBlockerRef: React.MutableRefObject<boolean>;
  onBlockerChange: (blocker: Blocker | null) => void;
}) {
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) => {
        if (bypassBlockerRef.current || !shouldBlockRef.current) {
          return false;
        }
        return (
          currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.search !== nextLocation.search ||
          currentLocation.hash !== nextLocation.hash
        );
      },
      [bypassBlockerRef, shouldBlockRef],
    ),
  );

  useEffect(() => {
    onBlockerChange(blocker);
  }, [blocker, onBlockerChange]);

  useEffect(() => () => onBlockerChange(null), [onBlockerChange]);

  return null;
}

type PendingLeaveAction = 'back' | 'cancel' | null;

export default function TaskDetail() {
  const { resolvedLanguage, t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dataRouterContext = useContext(UNSAFE_DataRouterContext);
  const { tasks, updateTask, deleteTask, toggleTaskComplete } = useTaskStore();
  const remoteUpdateStamp = useSyncStore((state) => (id ? state.remoteTaskUpdates[id] : undefined));
  const acknowledgeRemoteTaskUpdate = useSyncStore((state) => state.acknowledgeRemoteTaskUpdate);
  const [hasRemoteConflict, setHasRemoteConflict] = useState(false);

  const [task, setTask] = useState(() => tasks.find(t => t.id === id));
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<PendingLeaveAction>(null);
  const [routeBlocker, setRouteBlocker] = useState<Blocker | null>(null);
  const datePickerId = useId();
  const dateButtonRef = useRef<HTMLButtonElement>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [originalAttachments, setOriginalAttachments] = useState<Attachment[]>([]); // 编辑前的附件列表
  const [newlyAddedAttachments, setNewlyAddedAttachments] = useState<Attachment[]>([]); // 编辑时New attachments
  const newlyAddedAttachmentsRef = useRef<Attachment[]>([]);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [recurrence, setRecurrence] = useState<RecurrenceRule | undefined>(undefined);
  const [imagePreviews, setImagePreviews] = useState<Record<string, string>>({}); // 预加载的图片预览

  const isDirty = Boolean(
    task &&
      isEditing &&
      hasTaskDetailChanges(task, {
        title,
        description,
        priority,
        dueDate,
        recurrence,
        attachments,
        subtasks,
      }),
  );

  const shouldBlockRef = useRef(false);
  shouldBlockRef.current = isDirty;
  const bypassBlockerRef = useRef(false);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const currentTaskIdRef = useRef(task?.id);
  currentTaskIdRef.current = task?.id;

  // 预加载所有图片附件
  useEffect(() => {
    const loadAllPreviews = async () => {
      if (!task?.attachments || task.attachments.length === 0) return;

      const imageAttachments = task.attachments.filter(a => a.type.startsWith('image/'));
      if (imageAttachments.length === 0) return;

      const previewPromises = imageAttachments.map(async (att) => {
        if (att.path) {
          try {
            const response = await api.attachment.getAttachmentAsBase64(att.path);
            if (response.success && response.data) {
              const url = `data:${att.type};base64,${response.data}`;
              return [att.id, url] as [string, string];
            }
          } catch (err) {
            console.warn('[TaskDetail] Failed to load preview:', att.name, err);
          }
        }
        // 降级：使用 data 字段
        if (att.data) {
          const url = `data:${att.type};base64,${att.data}`;
          return [att.id, url] as [string, string];
        }
        return [att.id, ''] as [string, string];
      });

      const results = await Promise.all(previewPromises);
      const previewMap = Object.fromEntries(results.filter(([, v]) => v !== ''));
      setImagePreviews(previewMap);
    };

    loadAllPreviews();
  }, [task?.attachments]);

  const cleanupNewlyAddedAttachments = useCallback(async () => {
    const toDelete = newlyAddedAttachmentsRef.current;
    if (toDelete.length === 0) return;
    newlyAddedAttachmentsRef.current = [];
    setNewlyAddedAttachments([]);

    const seenPaths = new Set<string>();
    for (const att of toDelete) {
      if (att.path && !seenPaths.has(att.path)) {
        seenPaths.add(att.path);
        try {
          await api.attachment.deleteAttachment(att.path);
          console.log('[TaskDetail] Removing new attachment after canceling edits:', att.path);
        } catch (e) {
          console.warn('[TaskDetail] Failed to remove new attachment:', e);
        }
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      const orphaned = newlyAddedAttachmentsRef.current;
      if (orphaned.length === 0) return;
      newlyAddedAttachmentsRef.current = [];
      const seenPaths = new Set<string>();
      for (const att of orphaned) {
        if (att.path && !seenPaths.has(att.path)) {
          seenPaths.add(att.path);
          void api.attachment.deleteAttachment(att.path).catch((e) => {
            console.warn('[TaskDetail] Failed to clean up temporary attachment:', e);
          });
        }
      }
    };
  }, []);

  useEffect(() => {
    const foundTask = tasks.find(t => t.id === id);
    if (foundTask) {
      const switchedTask = currentTaskIdRef.current !== foundTask.id;
      setTask(foundTask);
      if (switchedTask || !isEditingRef.current) {
        setTitle(foundTask.title);
        setDescription(foundTask.description || '');
        setPriority(foundTask.priority);
        setDueDate(foundTask.dueDate || '');
        setAttachments(foundTask.attachments || []);
        setSubtasks(sortSubtasks(foundTask.subtasks));
        setRecurrence(foundTask.recurrence);
        if (switchedTask) {
          void cleanupNewlyAddedAttachments();
          setIsEditing(false);
          setHasRemoteConflict(false);
          if (id) acknowledgeRemoteTaskUpdate(id);
          setShowDatePicker(false);
          setOriginalAttachments([]);
          setNewlyAddedAttachments([]);
          setPendingLeaveAction(null);
          bypassBlockerRef.current = false;
        }
      }
    } else if (id) {
      // 待办不存在，返回首页
      bypassBlockerRef.current = true;
      navigate('/');
    }
  }, [id, tasks, navigate, cleanupNewlyAddedAttachments, acknowledgeRemoteTaskUpdate]);

  const resetDraftFromTask = useCallback((sourceTask: Task) => {
    setTitle(sourceTask.title);
    setDescription(sourceTask.description || '');
    setPriority(sourceTask.priority);
    setDueDate(sourceTask.dueDate || '');
    setShowDatePicker(false);
    setAttachments(sourceTask.attachments || []);
    setOriginalAttachments([]);
    newlyAddedAttachmentsRef.current = [];
    setNewlyAddedAttachments([]);
    setSubtasks(sortSubtasks(sourceTask.subtasks));
    setRecurrence(sourceTask.recurrence);
    setHasRemoteConflict(false);
  }, []);

  useEffect(() => {
    if (!id || !remoteUpdateStamp) return;
    const latestTask = tasks.find((item) => item.id === id);
    if (!latestTask) return;
    if (isEditingRef.current && shouldBlockRef.current) {
      setHasRemoteConflict(true);
    } else {
      if (isEditingRef.current) {
        resetDraftFromTask(latestTask);
      }
      setHasRemoteConflict(false);
      acknowledgeRemoteTaskUpdate(id);
    }
  }, [id, remoteUpdateStamp, tasks, resetDraftFromTask, acknowledgeRemoteTaskUpdate]);

  if (!task) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="text-6xl mb-4">🔍</div>
          <div className="text-lg text-muted-foreground mb-4">{t('task.notFound')}</div>
          <button
            onClick={() => navigate('/')}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
          >
            {t('task.backHome')}
          </button>
        </div>
      </div>
    );
  }

  const handleSave = async (): Promise<boolean> => {
    if (!title.trim()) {
      toast.error(t('task.titleRequired'));
      return false;
    }

    setIsSaving(true);

    console.log('[TaskDetail] handleSave - originalAttachments:', originalAttachments.length);
    console.log('[TaskDetail] handleSave - attachments (current):', attachments.length);

    // 找出被删除的附件（原来有，或本次编辑期间新上传但又被移除的文件）
    const currentAttachmentIds = new Set(attachments.map(a => a.id));
    const removedCandidates = [...originalAttachments, ...newlyAddedAttachments];
    const seenPaths = new Set<string>();
    const deletedAttachments = removedCandidates.filter(a => {
      if (currentAttachmentIds.has(a.id)) return false;
      if (!a.path) return true;
      if (seenPaths.has(a.path)) return false;
      seenPaths.add(a.path);
      return true;
    });
    console.log('[TaskDetail] handleSave - deletedAttachments:', deletedAttachments.length, deletedAttachments.map(a => a.name));

    const normalizedSubtasks = normalizeSubtasks(subtasks);
    const request: UpdateTaskRequest = {
      title: title.trim(),
      description: description.trim() || undefined,
      priority,
      dueDate: dueDate || undefined,
      clearDueDate: !dueDate && Boolean(task.dueDate),
      attachments: attachments, // 始终传递，即使是空数组也会清空附件
      subtasks: normalizedSubtasks, // 始终传递，确保删除最后一个子任务能持久化清空
      recurrence,
    };

    console.log('[TaskDetail] handleSave - request.attachments:', request.attachments?.length);

    try {
      const result = await updateTask(task.id, request);
      if (result === false) {
        return false;
      }

      // 仅在持久化成功后再清理被移除的附件文件，避免保存失败时误删仍在引用的文件
      for (const att of deletedAttachments) {
        if (att.path) {
          try {
            console.log('[TaskDetail] handleSave - deleting file:', att.path);
            const response = await api.attachment.deleteAttachment(att.path);
            if (response.success) {
              console.log('[TaskDetail] Removed attachment file:', att.path);
            } else {
              console.warn('[TaskDetail] Failed to remove attachment file:', response.error);
            }
          } catch (e) {
            console.warn('[TaskDetail] Failed to delete attachment:', e);
          }
        } else {
          console.log('[TaskDetail] Skipped removing attachment with no path:', att.name);
        }
      }

      setIsEditing(false);
      setHasRemoteConflict(false);
      if (id) acknowledgeRemoteTaskUpdate(id);
      setShowDatePicker(false);
      // 清空原始附件列表和新上传列表
      setOriginalAttachments([]);
      newlyAddedAttachmentsRef.current = [];
      setNewlyAddedAttachments([]);
      return true;
    } catch (error) {
      console.error('Update task error:', error);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const closeUnsavedDialog = () => {
    if (isSaving || isDiscarding) return;
    setPendingLeaveAction(null);
    if (routeBlocker?.state === 'blocked') {
      routeBlocker.reset?.();
    }
  };

  const handleBack = async () => {
    if (isEditing && isDirty) {
      setPendingLeaveAction('back');
      return;
    }
    if (isEditing) {
      await cleanupNewlyAddedAttachments();
      resetDraftFromTask(task);
      setIsEditing(false);
      setHasRemoteConflict(false);
      if (id) acknowledgeRemoteTaskUpdate(id);
    }
    shouldBlockRef.current = false;
    bypassBlockerRef.current = true;
    navigate('/');
  };

  const handleCancelEdit = async () => {
    if (isDirty) {
      setPendingLeaveAction('cancel');
      return;
    }
    await cleanupNewlyAddedAttachments();
    resetDraftFromTask(task);
    setIsEditing(false);
  };

  const handleDiscardAndLeave = async () => {
    if (isSaving || isDiscarding) return;
    setIsDiscarding(true);
    try {
      await cleanupNewlyAddedAttachments();
      resetDraftFromTask(task);
      setIsEditing(false);
      setHasRemoteConflict(false);
      if (id) acknowledgeRemoteTaskUpdate(id);
      shouldBlockRef.current = false;
      const action = pendingLeaveAction;
      setPendingLeaveAction(null);

      if (routeBlocker?.state === 'blocked') {
        bypassBlockerRef.current = true;
        routeBlocker.proceed?.();
      } else if (action === 'back') {
        bypassBlockerRef.current = true;
        navigate('/');
      }
    } finally {
      setIsDiscarding(false);
    }
  };

  const handleSaveAndLeave = async () => {
    if (isSaving || isDiscarding) return;
    if (!title.trim()) {
      toast.error(t('task.titleRequired'));
      closeUnsavedDialog();
      document.getElementById('task-detail-title')?.focus();
      return;
    }

    const saved = await handleSave();
    if (!saved) {
      closeUnsavedDialog();
      return;
    }

    shouldBlockRef.current = false;
    const action = pendingLeaveAction;
    setPendingLeaveAction(null);

    if (routeBlocker?.state === 'blocked') {
      bypassBlockerRef.current = true;
      routeBlocker.proceed?.();
    } else if (action === 'back') {
      bypassBlockerRef.current = true;
      navigate('/');
    }
  };

  const showUnsavedDialog = pendingLeaveAction !== null || routeBlocker?.state === 'blocked';

  const handleDeleteConfirm = async () => {
    setIsDeleting(true);
    setShowDeleteDialog(false);
    
    try {
      await deleteTask(task.id);
      navigate('/');
    } catch (error) {
      console.error('Delete task error:', error);
      setIsDeleting(false);
    }
  };

  const handleToggleComplete = async () => {
    try {
      await toggleTaskComplete(task.id);
    } catch (error) {
      console.error('Toggle task complete error:', error);
    }
  };

  const handleQuickUpdateSubtasks = async (nextSubtasks: Subtask[]): Promise<boolean> => {
    const normalized = normalizeSubtasks(nextSubtasks);
    try {
      const result = await updateTask(task.id, { subtasks: normalized });
      return result !== false;
    } catch (error) {
      console.error('Update subtasks error:', error);
      toast.error(t('task.updateSubtasksFailed'));
      return false;
    }
  };

  const formatDate = (dateString: string) => getTaskDueStatus(dateString).label;

  const getDateColor = (dateString: string) => {
    const { tone } = getTaskDueStatus(dateString);
    if (tone === 'overdue') {
      return 'text-red-600';
    } else if (tone === 'today') {
      return 'text-orange-600';
    } else {
      return 'text-muted-foreground';
    }
  };

  return (
    <div className="task-detail-page container mx-auto px-4 py-4 max-w-4xl">
      {dataRouterContext && (
        <NavigationBlockerBridge
          shouldBlockRef={shouldBlockRef}
          bypassBlockerRef={bypassBlockerRef}
          onBlockerChange={setRouteBlocker}
        />
      )}
      {/* 头部导航 */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => void handleBack()}
          className="flex items-center space-x-2 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>{t('common.back')}</span>
        </button>
        
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                onClick={() => void handleCancelEdit()}
                className="px-4 py-2 text-muted-foreground hover:text-foreground transition-colors"
              >
                {t('common.cancel')}
              </button>
              
              <button
                onClick={() => void handleSave()}
                disabled={!title.trim() || isSaving}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center space-x-2"
              >
                {isSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin"></div>
                    <span>{t('common.saving')}</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{t('common.save')}</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  // 保存编辑前的附件列表
                  bypassBlockerRef.current = false;
                  setOriginalAttachments(task.attachments || []);
                  newlyAddedAttachmentsRef.current = [];
                  setNewlyAddedAttachments([]);
                  setSubtasks(sortSubtasks(task.subtasks));
                  setIsEditing(true);
                }}
                aria-label={t('task.editTask')}
                title={t('task.editTask')}
                className="task-detail-icon-button text-primary"
              >
                <Edit3 className="w-4 h-4" aria-hidden="true" />
              </button>
              
              <button
                onClick={() => setShowDeleteDialog(true)}
                disabled={isDeleting}
                aria-label={isDeleting ? t('task.deletingTask') : t('task.deleteTask')}
                aria-busy={isDeleting}
                title={t('task.deleteTask')}
                className="task-detail-icon-button task-detail-icon-button--danger disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeleting ? (
                  <span aria-hidden="true" className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {hasRemoteConflict && isEditing && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-foreground"
        >
          <span className="font-medium">{t('sync.remoteConflict.message')}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetDraftFromTask(task);
                if (id) acknowledgeRemoteTaskUpdate(id);
              }}
              className="rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              {t('sync.remoteConflict.loadLatest')}
            </button>
            <button
              type="button"
              onClick={() => {
                setHasRemoteConflict(false);
                if (id) acknowledgeRemoteTaskUpdate(id);
              }}
              className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('sync.remoteConflict.keepLocal')}
            </button>
          </div>
        </div>
      )}

      {/* 待办详情：两栏布局 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 左侧主内容区域 */}
        <Surface className="task-detail-content lg:col-span-2 bg-card border border-border rounded-lg p-4 space-y-4">
          {/* 待办标题 */}
          <div>
            <label htmlFor="task-detail-title" className="block text-sm font-medium text-muted-foreground mb-2 flex items-center">
              <Type className="w-4 h-4 mr-2" />
              {t('task.titleLabel')}
            </label>
            {isEditing ? (
              <AutosizeTextarea
                id="task-detail-title"
                rows={1}
                wrap="soft"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxHeight={240}
                resetKey={`${task.id}:${isEditing}`}
                className="task-detail-text w-full px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-xl font-semibold"
                placeholder={t('task.titlePlaceholder')}
                maxLength={100}
              />
            ) : (
              <h1 className={`task-detail-text task-detail-title task-detail-selectable text-xl font-semibold ${task.completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                {task.title}
              </h1>
            )}
          </div>

          {/* 待办描述 */}
          <div>
            <label htmlFor="task-detail-description" className="block text-sm font-medium text-muted-foreground mb-2 flex items-center">
              <AlignLeft className="w-4 h-4 mr-2" />
              {t('task.descriptionLabel')}
            </label>
            {isEditing ? (
              <div>
                <AutosizeTextarea
                  id="task-detail-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  wrap="soft"
                  resizable
                  minHeight={64}
                  resetKey={`${task.id}:${isEditing}`}
                  resizeHandleLabel={t('task.resizeDescriptionLabel')}
                  className="task-detail-text w-full px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-foreground min-h-16 max-h-[40vh]"
                  placeholder={t('task.descriptionPlaceholder')}
                  rows={task.description?.trim() ? 3 : 2}
                  maxLength={500}
                />
                <div className="mt-1 text-xs text-muted-foreground text-right">
                  {description.length}/500
                </div>
              </div>
            ) : (
              <div className="task-detail-text task-detail-description task-detail-selectable text-foreground whitespace-pre-wrap" data-empty={!task.description?.trim()}>
                {task.description?.trim() ? task.description : (
                  <span className="text-muted-foreground italic">{t('task.noDescription')}</span>
                )}
              </div>
            )}
          </div>

          <TaskSubtasksSection
            taskId={task.id}
            taskCompleted={task.completed}
            taskSubtasks={task.subtasks}
            editingSubtasks={subtasks}
            isEditing={isEditing}
            onEditingSubtasksChange={setSubtasks}
            onQuickUpdateSubtasks={handleQuickUpdateSubtasks}
          />

          <TaskAttachmentsSection
            taskId={task.id}
            taskAttachments={task.attachments ?? []}
            editingAttachments={attachments}
            imagePreviews={imagePreviews}
            isEditing={isEditing}
            onAttachmentsChange={setAttachments}
            onFilesAdded={(newFiles) => {
              console.log('[TaskDetail] New attachments:', newFiles.map(file => file.path || file.name));
              setNewlyAddedAttachments(previous => {
                const next = [...previous, ...newFiles];
                newlyAddedAttachmentsRef.current = next;
                return next;
              });
            }}
          />
        </Surface>

        {/* 右侧侧边栏 */}
        <div className="lg:col-span-1 space-y-3">
          {/* 详情模块 */}
          <Surface className="bg-card border border-border rounded-lg p-3 space-y-3">
            <h3 className="task-detail-section-heading flex items-center gap-2 font-semibold text-foreground"><Info className="h-4 w-4 text-muted-foreground" />{t('task.detailsHeading')}</h3>
            
            {/* 优先级 */}
            <div className="flex items-center justify-between">
              <div className="flex items-center text-sm text-foreground">
                <Flag className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>{t('task.priorityLabel')}</span>
              </div>
              {isEditing ? (
                <div className="flex space-x-1 w-3/5">
                  {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`flex-1 px-2 py-1 rounded-md border text-xs font-medium transition-colors ${priority === p ? getPriorityBadgeClass(p) : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}>
                      {getPriorityLabel(p, 'short')}
                    </button>
                  ))}
                </div>
              ) : (
                <div className={`inline-flex px-3 py-1 rounded-full border text-sm font-medium ${getPriorityBadgeClass(task.priority)}`}>
                  {getPriorityLabel(task.priority, 'full')}
                </div>
              )}
            </div>

            {/* 截止日期 */}
            <div className="task-detail-due-row task-detail-field-row flex items-center justify-between gap-3">
              <div className="flex shrink-0 items-center text-sm text-foreground">
                <Calendar className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>{t('task.dueDateLabel')}</span>
              </div>
              {isEditing ? (
                <div className="task-detail-field-control">
                  <button
                    type="button"
                    ref={dateButtonRef}
                    aria-label={t('task.setDueDate')}
                    aria-haspopup="dialog"
                    aria-expanded={showDatePicker}
                    aria-controls={showDatePicker ? datePickerId : undefined}
                    onClick={() => setShowDatePicker(!showDatePicker)}
                    className="task-detail-date-trigger task-detail-field-trigger px-3 py-2 text-sm bg-background border border-border rounded-lg hover:bg-muted text-right"
                  >
                    {dueDate ? (() => {
                      const date = parseDueDate(dueDate)?.date ?? new Date(dueDate);
                      return isNaN(date.getTime()) ? t('task.setDate') : formatShortDateTime(date, resolvedLanguage);
                    })() : t('task.setDate')}
                  </button>
                  
                  <DueDateDialog open={showDatePicker} id={datePickerId} value={dueDate} returnFocus={dateButtonRef}
                    onCancel={() => setShowDatePicker(false)}
                    onClear={() => { setDueDate(''); setShowDatePicker(false); }}
                    onConfirm={value => { setDueDate(value); setShowDatePicker(false); }} />
                </div>
              ) : (
                <div className="text-right">
                  {task.dueDate ? (
                    <div className="space-y-0.5">
                      <div className="text-sm font-medium text-foreground">{formatLocalizedDate(parseDueDate(task.dueDate)?.date ?? new Date(task.dueDate), resolvedLanguage)}</div>
                      {!task.completed && (
                        <div className={`text-sm ${getDateColor(task.dueDate)}`}>
                          {formatDate(task.dueDate)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground italic">{t('task.dueNotSet')}</span>
                  )}
                </div>
              )}
            </div>

            {/* 循环设置 */}
            <div className="task-detail-field-row flex items-center justify-between gap-3">
              <div className="flex items-center text-sm text-foreground">
                <Repeat className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>{t('task.repeatLabel')}</span>
              </div>
              {isEditing ? (
                <div className="task-detail-field-control">
                  <RecurrenceEditor
                    value={recurrence}
                    onChange={setRecurrence}
                    buttonClassName="task-detail-field-trigger px-3 py-2 text-sm bg-background border border-border rounded-lg hover:bg-muted text-right"
                  />
                </div>
              ) : (
                <div className="text-right">
                  {task.recurrence ? (
                    <span className="text-sm font-medium text-primary">
                      {formatRecurrenceText(task.recurrence)}
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground italic">{t('task.noRepeat')}</span>
                  )}
                </div>
              )}
            </div>

            {/* 创建时间 */}
            <div className="flex items-center justify-between">
              <div className="flex items-center text-sm text-foreground">
                <Clock className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>{t('task.createdAtLabel')}</span>
              </div>
              <div className="text-sm text-muted-foreground">
                {task.createdAt ? (() => {
                  const date = new Date(task.createdAt);
                  return isNaN(date.getTime()) ? t('task.invalidDate') : formatLocalizedDateTime(date, resolvedLanguage);
                })() : t('common.unknown')}
              </div>
            </div>

            {/* 更新时间 */}
            {task.updatedAt && (
              <div className="flex items-center justify-between">
                <div className="flex items-center text-sm text-foreground">
                  <Clock12 className="w-4 h-4 mr-2 text-muted-foreground" />
                  <span>{t('task.updatedAtLabel')}</span>
                </div>
                <div className="text-sm text-muted-foreground">
                  {(() => {
                    const date = new Date(task.updatedAt);
                    return isNaN(date.getTime()) ? t('task.invalidDate') : formatLocalizedDateTime(date, resolvedLanguage);
                  })()}
                </div>
              </div>
            )}
          </Surface>

          {/* 状态模块 - 移到下面 */}
          <Surface className="bg-card border border-border rounded-lg p-3">
            <label className="block text-sm font-medium text-muted-foreground mb-3">{t('task.statusLabel')}</label>
            <button
              onClick={handleToggleComplete}
              className={`w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-lg transition-colors font-medium text-sm ${
                task.completed 
                  ? 'bg-green-100 text-green-700 hover:bg-green-200' 
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {task.completed ? <CheckCircle className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
              <span>{task.completed ? t('task.completedStatus') : t('task.markAsComplete')}</span>
            </button>
          </Surface>
        </div>
      </div>

      {/* Unsaved Changes Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showUnsavedDialog}
        title={t('task.unsavedTitle')}
        description={t('task.unsavedDescription')}
        onClose={closeUnsavedDialog}
        actions={[
          {
            label: t('task.continueEditing'),
            variant: 'secondary',
            onClick: closeUnsavedDialog,
            disabled: isSaving || isDiscarding,
          },
          {
            label: t('task.discardChanges'),
            variant: 'danger',
            onClick: () => void handleDiscardAndLeave(),
            disabled: isSaving,
            loading: isDiscarding,
          },
          {
            label: t('task.saveAndLeave'),
            variant: 'primary',
            onClick: () => void handleSaveAndLeave(),
            disabled: isDiscarding,
            loading: isSaving,
          },
        ]}
      />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        isOpen={showDeleteDialog}
        task={task}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
