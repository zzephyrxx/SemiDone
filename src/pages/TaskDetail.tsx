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
import ConfirmDialog from '../components/ConfirmDialog';
import DeleteConfirmDialog from '../components/DeleteConfirmDialog';
import RecurrenceEditor from '../components/RecurrenceEditor';
import DueDateDialog from '../components/DueDateDialog';
import TaskAttachmentsSection from '../components/TaskAttachmentsSection';
import TaskSubtasksSection from '../components/TaskSubtasksSection';
import AutosizeTextarea from '../components/AutosizeTextarea';
import MarkdownContent from '../components/MarkdownContent';
import type { Task, Priority, UpdateTaskRequest, Attachment, RecurrenceRule, Subtask } from '../types';
import { api } from '../api/tauri';
import { formatRecurrenceText } from '../utils/recurrence';
import { normalizeSubtasks, sortSubtasks } from '../utils/subtasks';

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
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dataRouterContext = useContext(UNSAFE_DataRouterContext);
  const { tasks, updateTask, deleteTask, toggleTaskComplete } = useTaskStore();

  const [task, setTask] = useState(() => tasks.find(t => t.id === id));
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [descriptionMode, setDescriptionMode] = useState<'edit' | 'preview'>('edit');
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
  const [newlyAddedAttachments, setNewlyAddedAttachments] = useState<Attachment[]>([]); // 编辑时新上传的附件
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
            console.warn('[TaskDetail] 加载预览失败:', att.name, err);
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
          setIsEditing(false);
          setDescriptionMode('edit');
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
  }, [id, tasks, navigate]);

  const cleanupNewlyAddedAttachments = useCallback(async () => {
    for (const att of newlyAddedAttachments) {
      if (att.path) {
        try {
          await api.attachment.deleteAttachment(att.path);
          console.log('[TaskDetail] 放弃编辑，删除新上传的文件:', att.path);
        } catch (e) {
          console.warn('[TaskDetail] 删除新上传文件失败:', e);
        }
      }
    }
  }, [newlyAddedAttachments]);

  const resetDraftFromTask = useCallback((sourceTask: Task) => {
    setTitle(sourceTask.title);
    setDescription(sourceTask.description || '');
    setDescriptionMode('edit');
    setPriority(sourceTask.priority);
    setDueDate(sourceTask.dueDate || '');
    setShowDatePicker(false);
    setAttachments(sourceTask.attachments || []);
    setOriginalAttachments([]);
    setNewlyAddedAttachments([]);
    setSubtasks(sortSubtasks(sourceTask.subtasks));
    setRecurrence(sourceTask.recurrence);
  }, []);

  if (!task) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="text-6xl mb-4">🔍</div>
          <div className="text-lg text-muted-foreground mb-4">待办不存在</div>
          <button
            onClick={() => navigate('/')}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
          >
            返回首页
          </button>
        </div>
      </div>
    );
  }

  const handleSave = async (): Promise<boolean> => {
    if (!title.trim()) {
      toast.error('请输入待办标题');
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

    // 删除被移除的附件文件
    for (const att of deletedAttachments) {
      if (att.path) {
        try {
          console.log('[TaskDetail] handleSave - deleting file:', att.path);
          const response = await api.attachment.deleteAttachment(att.path);
          if (response.success) {
            console.log('[TaskDetail] 已删除附件文件:', att.path);
          } else {
            console.warn('[TaskDetail] 删除附件文件失败:', response.error);
          }
        } catch (e) {
          console.warn('[TaskDetail] 删除附件异常:', e);
        }
      } else {
        console.log('[TaskDetail] 删除附件无 path，跳过文件删除:', att.name);
      }
    }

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
      setIsEditing(false);
      setDescriptionMode('edit');
      setShowDatePicker(false);
      // 清空原始附件列表和新上传列表
      setOriginalAttachments([]);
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
      toast.error('请输入待办标题');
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
      toast.error('更新子任务失败');
      return false;
    }
  };

  const getPriorityColor = (p: Priority) => {
    switch (p) {
      case 'high':
        return 'border-red-200 bg-red-50 text-red-700';
      case 'medium':
        return 'border-yellow-200 bg-yellow-50 text-yellow-700';
      case 'low':
        return 'border-green-200 bg-green-50 text-green-700';
      default:
        return 'border-gray-200 bg-gray-50 text-gray-700';
    }
  };

  const getPriorityLabel = (p: Priority) => {
    switch (p) {
      case 'high':
        return '高优先级';
      case 'medium':
        return '中优先级';
      case 'low':
        return '低优先级';
      default:
        return '中优先级';
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = date.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) {
      return `已逾期 ${Math.abs(diffDays)} 天`;
    } else if (diffDays === 0) {
      return '今天到期';
    } else if (diffDays === 1) {
      return '明天到期';
    } else {
      return `${diffDays} 天后到期`;
    }
  };

  const getDateColor = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = date.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) {
      return 'text-red-600';
    } else if (diffDays === 0) {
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
          <span>返回</span>
        </button>
        
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                onClick={() => void handleCancelEdit()}
                className="px-4 py-2 text-muted-foreground hover:text-foreground transition-colors"
              >
                取消
              </button>
              
              <button
                onClick={() => void handleSave()}
                disabled={!title.trim() || isSaving}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center space-x-2"
              >
                {isSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin"></div>
                    <span>保存中...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>保存</span>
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
                  setNewlyAddedAttachments([]);
                  setSubtasks(sortSubtasks(task.subtasks));
                  setDescriptionMode('edit');
                  setIsEditing(true);
                }}
                aria-label="编辑待办"
                title="编辑待办"
                className="task-detail-icon-button text-primary"
              >
                <Edit3 className="w-4 h-4" aria-hidden="true" />
              </button>
              
              <button
                onClick={() => setShowDeleteDialog(true)}
                disabled={isDeleting}
                aria-label={isDeleting ? '正在删除待办' : '删除待办'}
                aria-busy={isDeleting}
                title="删除待办"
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

      {/* 待办详情：两栏布局 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 左侧主内容区域 */}
        <Surface className="task-detail-content lg:col-span-2 bg-card border border-border rounded-lg p-4 space-y-4">
          {/* 待办标题 */}
          <div>
            <label htmlFor="task-detail-title" className="block text-sm font-medium text-muted-foreground mb-2 flex items-center">
              <Type className="w-4 h-4 mr-2" />
              待办标题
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
                placeholder="输入待办标题..."
                maxLength={100}
              />
            ) : (
              <h1 className={`task-detail-text text-xl font-semibold ${task.completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                {task.title}
              </h1>
            )}
          </div>

          {/* 待办描述 */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor="task-detail-description" className="text-sm font-medium text-muted-foreground flex items-center">
                <AlignLeft className="w-4 h-4 mr-2" />
                待办描述
              </label>
              {isEditing && (
                <div
                  role="group"
                  aria-label="待办描述模式"
                  className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5 text-xs"
                >
                  <button
                    type="button"
                    aria-pressed={descriptionMode === 'edit'}
                    onClick={() => setDescriptionMode('edit')}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      descriptionMode === 'edit'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    aria-pressed={descriptionMode === 'preview'}
                    onClick={() => setDescriptionMode('preview')}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      descriptionMode === 'preview'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    预览
                  </button>
                </div>
              )}
            </div>
            {isEditing ? (
              <div>
                {descriptionMode === 'edit' ? (
                  <AutosizeTextarea
                    id="task-detail-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    wrap="soft"
                    resizable
                    minHeight={64}
                    resetKey={`${task.id}:${isEditing}`}
                    resizeHandleLabel="拖动调整待办描述高度"
                    className="task-detail-text w-full px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-foreground min-h-16 max-h-[40vh]"
                    placeholder="添加待办描述（支持 Markdown）..."
                    rows={task.description?.trim() ? 3 : 2}
                    maxLength={5000}
                  />
                ) : (
                  <div
                    data-testid="task-detail-description-preview"
                    className="task-detail-text task-detail-description-preview w-full px-3 py-2 bg-background border border-border rounded-lg text-foreground min-h-16"
                  >
                    {description.trim() ? (
                      <MarkdownContent content={description} />
                    ) : (
                      <span className="text-muted-foreground italic">暂无可预览的描述内容</span>
                    )}
                  </div>
                )}
                <div className="mt-1 text-xs text-muted-foreground text-right">
                  {description.length}/5000
                </div>
              </div>
            ) : (
              <div className="task-detail-text task-detail-description text-foreground" data-empty={!task.description?.trim()}>
                {task.description?.trim() ? (
                  <MarkdownContent content={task.description} />
                ) : (
                  <span className="text-muted-foreground italic">暂无描述</span>
                )}
              </div>
            )}
          </div>

          <TaskSubtasksSection
            taskSubtasks={task.subtasks ?? []}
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
              console.log('[TaskDetail] 新上传的附件:', newFiles.map(file => file.path || file.name));
              setNewlyAddedAttachments(previous => [...previous, ...newFiles]);
            }}
          />
        </Surface>

        {/* 右侧侧边栏 */}
        <div className="lg:col-span-1 space-y-3">
          {/* 详情模块 */}
          <Surface className="bg-card border border-border rounded-lg p-3 space-y-3">
            <h3 className="task-detail-section-heading flex items-center gap-2 font-semibold text-foreground"><Info className="h-4 w-4 text-muted-foreground" />详情</h3>
            
            {/* 优先级 */}
            <div className="flex items-center justify-between">
              <div className="flex items-center text-sm text-foreground">
                <Flag className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>优先级</span>
              </div>
              {isEditing ? (
                <div className="flex space-x-1 w-3/5">
                  {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`flex-1 px-2 py-1 rounded-md border text-xs font-medium transition-colors ${priority === p ? getPriorityColor(p) : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}>
                      {getPriorityLabel(p).charAt(0)}
                    </button>
                  ))}
                </div>
              ) : (
                <div className={`inline-flex px-3 py-1 rounded-full border text-sm font-medium ${getPriorityColor(task.priority)}`}>
                  {getPriorityLabel(task.priority)}
                </div>
              )}
            </div>

            {/* 截止日期 */}
            <div className="task-detail-due-row task-detail-field-row flex items-center justify-between gap-3">
              <div className="flex shrink-0 items-center text-sm text-foreground">
                <Calendar className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>截止日期</span>
              </div>
              {isEditing ? (
                <div className="task-detail-field-control">
                  <button
                    type="button"
                    ref={dateButtonRef}
                    aria-label="设置截止日期"
                    aria-haspopup="dialog"
                    aria-expanded={showDatePicker}
                    aria-controls={showDatePicker ? datePickerId : undefined}
                    onClick={() => setShowDatePicker(!showDatePicker)}
                    className="task-detail-date-trigger task-detail-field-trigger px-3 py-2 text-sm bg-background border border-border rounded-lg hover:bg-muted text-right"
                  >
                    {dueDate ? (() => {
                      const date = new Date(dueDate);
                      return isNaN(date.getTime()) ? '设置日期' : date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
                    })() : '设置日期'}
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
                      <div className="text-sm font-medium text-foreground">{new Date(task.dueDate).toLocaleDateString()}</div>
                      {!task.completed && (
                        <div className={`text-sm ${getDateColor(task.dueDate)}`}>
                          {formatDate(task.dueDate)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground italic">未设置</span>
                  )}
                </div>
              )}
            </div>

            {/* 循环设置 */}
            <div className="task-detail-field-row flex items-center justify-between gap-3">
              <div className="flex items-center text-sm text-foreground">
                <Repeat className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>重复</span>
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
                    <span className="text-sm text-muted-foreground italic">不重复</span>
                  )}
                </div>
              )}
            </div>

            {/* 创建时间 */}
            <div className="flex items-center justify-between">
              <div className="flex items-center text-sm text-foreground">
                <Clock className="w-4 h-4 mr-2 text-muted-foreground" />
                <span>创建时间</span>
              </div>
              <div className="text-sm text-muted-foreground">
                {task.createdAt ? (() => {
                  const date = new Date(task.createdAt);
                  return isNaN(date.getTime()) ? '日期格式错误' : date.toLocaleString();
                })() : '未知'}
              </div>
            </div>

            {/* 更新时间 */}
            {task.updatedAt && (
              <div className="flex items-center justify-between">
                <div className="flex items-center text-sm text-foreground">
                  <Clock12 className="w-4 h-4 mr-2 text-muted-foreground" />
                  <span>更新时间</span>
                </div>
                <div className="text-sm text-muted-foreground">
                  {(() => {
                    const date = new Date(task.updatedAt);
                    return isNaN(date.getTime()) ? '日期格式错误' : date.toLocaleString();
                  })()}
                </div>
              </div>
            )}
          </Surface>

          {/* 状态模块 - 移到下面 */}
          <Surface className="bg-card border border-border rounded-lg p-3">
            <label className="block text-sm font-medium text-muted-foreground mb-3">状态</label>
            <button
              onClick={handleToggleComplete}
              className={`w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-lg transition-colors font-medium text-sm ${
                task.completed 
                  ? 'bg-green-100 text-green-700 hover:bg-green-200' 
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {task.completed ? <CheckCircle className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
              <span>{task.completed ? '已完成' : '标记为完成'}</span>
            </button>
          </Surface>
        </div>
      </div>

      {/* Unsaved Changes Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showUnsavedDialog}
        title="放弃未保存的修改？"
        description="当前待办有未保存的编辑内容。你可以先保存再离开，或直接放弃修改。"
        onClose={closeUnsavedDialog}
        actions={[
          {
            label: '继续编辑',
            variant: 'secondary',
            onClick: closeUnsavedDialog,
            disabled: isSaving || isDiscarding,
          },
          {
            label: '放弃修改',
            variant: 'danger',
            onClick: () => void handleDiscardAndLeave(),
            disabled: isSaving,
            loading: isDiscarding,
          },
          {
            label: '保存并离开',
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
