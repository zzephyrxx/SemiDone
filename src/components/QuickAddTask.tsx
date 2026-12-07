import { tAppError } from '../i18n/runtime';
import { formatShortDateTime, useI18n } from '../i18n';
import { isMacOS } from '../platform/runtime';
import React, { useCallback, useId, useState, useRef, useEffect } from 'react';
import { Plus, X, Calendar, Flag, Type, AlignLeft, Paperclip, Repeat, ListTodo, CheckCircle, Circle, GripVertical } from '../ui/icons';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Priority, CreateTaskRequest, Attachment, RecurrenceRule, Subtask } from '../types';
import { createSubtaskItem, normalizeSubtasks, reindexSubtasks, toggleSubtaskAndReorder } from '../utils/subtasks';
import { getPriorityBadgeClass, getPriorityLabel } from '../utils/priorityStyles';
import { useSubtaskDragReorder } from '../hooks/useSubtaskDragReorder';
import { toast } from 'sonner';
import RecurrenceEditor from './RecurrenceEditor';
import DueDateDialog from './DueDateDialog';
import AutosizeTextarea from './AutosizeTextarea';

interface QuickAddTaskProps {
  onClose: () => void;
}

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024; // 10MB
const TOTAL_MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_ATTACHMENT_SIZE_MB = MAX_ATTACHMENT_SIZE / (1024 * 1024);
const TOTAL_MAX_ATTACHMENT_SIZE_MB = TOTAL_MAX_ATTACHMENT_SIZE / (1024 * 1024);

export default function QuickAddTask({ onClose }: QuickAddTaskProps) {
  const { resolvedLanguage, t } = useI18n();
  const { loadTasks } = useTaskStore();
  const { settings } = useSettingsStore();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [isDraggingAttachment, setIsDraggingAttachment] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceRule | undefined>(undefined);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [subtaskDraft, setSubtaskDraft] = useState('');

  const titleInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dateButtonRef = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const datePickerId = useId();

  const currentAttachmentSize = attachmentFiles.reduce((sum, file) => sum + file.size, 0);

  const addAttachmentFiles = useCallback((files: File[]) => {
    if (files.length === 0) return;

    const totalSizeAfterAdd = currentAttachmentSize + files.reduce((sum, file) => sum + file.size, 0);
    if (totalSizeAfterAdd > TOTAL_MAX_ATTACHMENT_SIZE) {
      toast.error(t('attachments.totalSizeExceeded', { totalMax: TOTAL_MAX_ATTACHMENT_SIZE_MB }));
      return;
    }

    const accepted: File[] = [];
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_SIZE) {
        toast.error(t('attachments.fileSizeExceeded', { name: file.name, maxSize: MAX_ATTACHMENT_SIZE_MB }));
        continue;
      }

      const potentialTotal = currentAttachmentSize + accepted.reduce((sum, f) => sum + f.size, 0) + file.size;
      if (potentialTotal > TOTAL_MAX_ATTACHMENT_SIZE) {
        toast.error(t('attachments.totalSizeExceeded', { totalMax: TOTAL_MAX_ATTACHMENT_SIZE_MB }));
        break;
      }

      accepted.push(file);
    }

    if (accepted.length > 0) {
      setAttachmentFiles((prev) => [...prev, ...accepted]);
    }
  }, [currentAttachmentSize, t]);

  useEffect(() => {
    titleInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!showAdvanced) return;

    const handlePaste = (e: ClipboardEvent) => {
      const files: File[] = [];
      const items = e.clipboardData?.items;
      if (items && items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.kind === 'file') {
            const file = item.getAsFile();
            if (file) {
              files.push(file);
            }
          }
        }
      }

      if (files.length === 0 && e.clipboardData?.files?.length) {
        files.push(...Array.from(e.clipboardData.files));
      }

      if (files.length > 0) {
        e.preventDefault();
        addAttachmentFiles(files);
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => {
      document.removeEventListener('paste', handlePaste);
    };
  }, [showAdvanced, addAttachmentFiles]);

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();

    if (submittingRef.current) return;

    if (!title.trim()) {
      titleInputRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      // 第一步：先创建任务（不带附件）
      const normalizedSubtasks = normalizeSubtasks(subtasks);
      const request: CreateTaskRequest = {
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        dueDate: dueDate || undefined,
        attachments: undefined, // 先不传附件
        subtasks: normalizedSubtasks.length > 0 ? normalizedSubtasks : undefined,
        recurrence,
      };

      // 直接调用 API 获取返回的任务
      const { api } = await import('../api/tauri');
      const response = await api.tasks.createTask(request);

      if (!response.success || !response.data) {
        toast.error(tAppError(response.error, 'quickAdd.createTaskFailed'));
        setIsSubmitting(false);
        return;
      }

      const taskId = response.data.id;

      // 第二步：如果有附件，保存附件并更新任务
      if (attachmentFiles.length > 0) {
        const updatedAttachments: Attachment[] = [];

        for (const file of attachmentFiles) {
          // 读取文件为 base64
          const base64 = await readFileAsBase64(file);
          const attachmentId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

          // 保存附件到文件系统
          const saveResponse = await api.attachment.saveAttachment(taskId, attachmentId, file.name, base64);

          if (saveResponse.success && saveResponse.data) {
            updatedAttachments.push({
              id: attachmentId,
              name: file.name,
              size: file.size,
              type: file.type || 'application/octet-stream',
              path: saveResponse.data,
              createdAt: new Date().toISOString(),
            });
          } else {
            console.warn('Failed to save attachment:', saveResponse.error);
          }
        }

        // 更新任务的附件
        if (updatedAttachments.length > 0) {
          await api.tasks.updateTask(taskId, { attachments: updatedAttachments });
        }
      }

      // 刷新任务列表
      await loadTasks();

      // 重置表单
      setTitle('');
      setDescription('');
      setPriority('medium');
      setDueDate('');
      setShowAdvanced(false);
      setAttachmentFiles([]);
      setRecurrence(undefined);
      setSubtasks([]);
      setSubtaskDraft('');
      setShowDatePicker(false);

      onClose();
    } catch (error) {
      console.error('Create task error:', error);
      toast.error(t('quickAdd.createTaskFailed'));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleAddSubtask = () => {
    const trimmed = subtaskDraft.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [...prev, createSubtaskItem(trimmed, prev.length)]);
    setSubtaskDraft('');
  };

  const handleRemoveSubtask = (subtaskId: string) => {
    setSubtasks((prev) =>
      reindexSubtasks(prev.filter((item) => item.id !== subtaskId)),
    );
  };

  const {
    draggingId: draggingSubtaskId,
    getRowStyle: getSubtaskRowStyle,
    reducedMotion: reducedSubtaskMotion,
    setRowRef: setSubtaskRowRef,
    setHandleRef: setSubtaskHandleRef,
    handlePointerDown: handleSubtaskPointerDown,
    handleKeyDown: handleSubtaskDragKeyDown,
    getDropPosition: getSubtaskDropPosition,
  } = useSubtaskDragReorder({
    items: subtasks,
    disabled: subtasks.length < 2,
    onReorder: setSubtasks,
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Portal controls belong to the topmost child dialog, not the task form.
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      void handleSubmit(e);
    }
  };

  const readFileAsBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="p-5 quick-add-card w-full min-w-0 max-h-[90vh] overflow-y-auto overflow-x-hidden">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center space-x-2">
          <div className="w-6 h-6 rounded bg-primary flex items-center justify-center">
            <Plus className="w-4 h-4 text-primary-foreground" />
          </div>
          <h2 className="text-lg font-semibold text-foreground">
            {settings.theme === 'light' ? t('quickAdd.titleLight') : t('quickAdd.titleDark')}
          </h2>
        </div>

        <button
          onClick={onClose}
          aria-label={t('quickAdd.closeAria')}
          className="dialog-close-button p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="min-w-0">
        {/* 待办标题 */}
        <div className="mb-3">
          <div className="relative">
            <Type className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              ref={titleInputRef}
              aria-label={t('task.titleLabel')}
              type="text"
              placeholder={settings.theme === 'light' ? t('quickAdd.placeholderLight') : t('quickAdd.placeholderDark')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-w-0 pl-10 pr-4 py-2.5 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-foreground placeholder-muted-foreground"
              maxLength={100}
            />
          </div>
          <div className="mt-1 text-xs text-muted-foreground text-right">
            {title.length}/100
          </div>
        </div>

        {/* 优先级与截止日期（默认可见） */}
        <div className="quick-add-options-row mb-3">
          {/* 优先级 */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              <Flag className="inline w-4 h-4 mr-1" />
              {t('taskFilter.sortPriority')}
            </label>
            <div className="quick-priority-options flex gap-1" role="group" aria-label={t('taskFilter.sortPriority')}>
              {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={priority === p}
                  onClick={() => setPriority(p)}
                  className={`
                    flex-1 min-w-0 px-2 py-2 rounded-lg border text-sm font-medium transition-colors
                    ${priority === p
                      ? getPriorityBadgeClass(p)
                      : 'border-border bg-background text-muted-foreground hover:bg-muted'
                    }
                  `}
                >
                  {getPriorityLabel(p)}
                </button>
              ))}
            </div>
          </div>

          {/* 截止日期 */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              <Calendar className="inline w-4 h-4 mr-1" />
              {t('task.dueDateLabel')}
            </label>
            <div className="relative">
              <button
                type="button"
                ref={dateButtonRef}
                aria-label={t('task.setDueDate')}
                aria-expanded={showDatePicker}
                aria-haspopup="dialog"
                aria-controls={showDatePicker ? datePickerId : undefined}
                onClick={() => {
                  setShowDatePicker(!showDatePicker);
                }}
                className="quick-due-date w-full px-2 py-2 text-right bg-background border border-border rounded-lg hover:bg-muted transition-colors text-foreground text-sm"
              >
                {dueDate ? formatShortDateTime(new Date(dueDate), resolvedLanguage) : t('task.setDueDate')}
              </button>

              <DueDateDialog open={showDatePicker} id={datePickerId} value={dueDate} returnFocus={dateButtonRef}
                onCancel={() => setShowDatePicker(false)}
                onClear={() => { setDueDate(''); setShowDatePicker(false); }}
                onConfirm={value => { setDueDate(value); setShowDatePicker(false); }} />
            </div>
          </div>
        </div>

        {/* 高级选项切换 */}
        <div className="mb-3">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="text-sm text-primary hover:text-primary/80 transition-colors"
          >
            {showAdvanced ? t('quickAdd.hideAdvanced') : t('quickAdd.showAdvanced')}
          </button>
        </div>

        {/* 高级选项 */}
        {showAdvanced && (
          <div className="space-y-3 mb-3">
            {/* 待办描述 */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                <AlignLeft className="inline w-4 h-4 mr-1" />
                {t('quickAdd.descriptionLabel')}
              </label>
              <AutosizeTextarea
                placeholder={t('task.descriptionPlaceholder')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                aria-label={t('task.descriptionLabel')}
                wrap="soft"
                resizable
                minHeight={64}
                resetKey={showAdvanced}
                resizeHandleLabel={t('task.resizeDescriptionLabel')}
                className="task-detail-text w-full px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-foreground min-h-16 max-h-[40vh]"
                rows={2}
                maxLength={500}
              />
              <div className="mt-1 text-xs text-muted-foreground text-right">
                {description.length}/500
              </div>
            </div>

            {/* 初始子任务 */}
            <div>
              <label
                htmlFor="quick-add-subtask-input"
                className="block text-sm font-medium text-foreground mb-2"
              >
                <ListTodo className="inline w-4 h-4 mr-1" />
                {t('quickAdd.subtasksLabel')}{subtasks.length > 0 ? ` (${subtasks.length})` : ''}
              </label>
              <div className="space-y-2">
                {subtasks.length > 0 && (
                  <ul className="space-y-1" aria-label={t('quickAdd.initialSubtasksAria')}>
                    {subtasks.map((item, index) => {
                      const isDragging = draggingSubtaskId === item.id;
                      const dropPos = getSubtaskDropPosition(index);
                      return (
                        <li
                          key={item.id}
                          ref={setSubtaskRowRef(item.id)}
                          data-dragging={isDragging ? 'true' : undefined}
                          data-drag-active={draggingSubtaskId ? 'true' : undefined}
                          data-reduced-motion={draggingSubtaskId && reducedSubtaskMotion ? 'true' : undefined}
                          data-drop-target={dropPos ?? undefined}
                          style={getSubtaskRowStyle(item.id, index)}
                          className="subtask-reorder-row flex items-center gap-2 rounded-lg border border-transparent bg-muted/60 px-2.5 py-1.5 text-sm transition-colors"
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={item.completed}
                            aria-label={t(item.completed ? 'subtasks.uncheckAria' : 'subtasks.checkAria', { title: item.title })}
                            onClick={() => setSubtasks(prev => toggleSubtaskAndReorder(prev, item.id))}
                            className={`-m-0.5 shrink-0 rounded-full p-0.5 transition-colors ${item.completed ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground hover:text-primary'}`}
                          >
                            {item.completed ? <CheckCircle className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                          </button>
                          <span className={`quick-add-subtask-title min-w-0 flex-1 truncate ${item.completed ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                            {item.title}
                          </span>
                          <div className="flex flex-shrink-0 items-center gap-0.5">
                            <button
                              ref={setSubtaskHandleRef(item.id)}
                              type="button"
                              disabled={subtasks.length < 2}
                              onPointerDown={handleSubtaskPointerDown(item.id, index)}
                              onKeyDown={handleSubtaskDragKeyDown(item.id, index)}
                              aria-label={t('subtasks.dragAria', { title: item.title })}
                              title={t('subtasks.dragTooltip')}
                              style={{ touchAction: 'none' }}
                              className="subtask-drag-handle p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-grab active:cursor-grabbing disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSubtask(item.id)}
                              aria-label={t('subtasks.deleteAria', { title: item.title })}
                              className="flex-shrink-0 p-0.5 rounded text-muted-foreground hover:text-red-600 hover:bg-red-50 transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="flex items-center gap-2">
                  <input
                    id="quick-add-subtask-input"
                    type="text"
                    aria-label={t('subtasks.addAria')}
                    placeholder={t('quickAdd.subtaskPlaceholder')}
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        if (e.ctrlKey || e.metaKey) return;
                        e.preventDefault();
                        e.stopPropagation();
                        handleAddSubtask();
                      }
                    }}
                    maxLength={200}
                    className="min-w-0 flex-1 px-3 py-1.5 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm text-foreground placeholder-muted-foreground"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubtask}
                    disabled={!subtaskDraft.trim()}
                    aria-label={t('subtasks.confirmAddAria')}
                    className="inline-flex flex-shrink-0 items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-medium text-foreground hover:bg-muted disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('common.add')}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 附件上传 - 使用原生input收集File对象，保存时再存储 */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                <Paperclip className="inline w-4 h-4 mr-1" />
                {t('quickAdd.attachmentsLabel')}
              </label>
              <div className="space-y-3">
                {/* 上传区域 */}
                <div
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingAttachment(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'copy';
                    setIsDraggingAttachment(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (
                      e.clientX < rect.left ||
                      e.clientX >= rect.right ||
                      e.clientY < rect.top ||
                      e.clientY >= rect.bottom
                    ) {
                      setIsDraggingAttachment(false);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingAttachment(false);
                    const files = Array.from(e.dataTransfer.files);
                    if (files.length > 0) {
                      addAttachmentFiles(files);
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-lg px-4 py-3 text-center cursor-pointer transition-colors ${
                    isDraggingAttachment
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary hover:bg-muted/50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) {
                        addAttachmentFiles(files);
                      }
                      // 重置input以允许重复选择同一文件
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <Paperclip className="w-6 h-6 mx-auto mb-1.5 text-muted-foreground" />
                  <div className="text-sm text-foreground">
                    {t('attachments.uploadPrompt')}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {t('attachments.uploadLimit', { maxSize: MAX_ATTACHMENT_SIZE_MB, used: formatFileSize(currentAttachmentSize), totalMax: TOTAL_MAX_ATTACHMENT_SIZE_MB })}
                  </div>
                </div>

                {/* 已选文件列表 */}
                {attachmentFiles.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-sm font-medium text-foreground">
                      {t('attachments.addedCount', { count: attachmentFiles.length })}
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {attachmentFiles.map((file, index) => (
                        <div
                          key={`${file.name}-${index}`}
                          className="flex items-center space-x-3 p-2 bg-muted rounded-lg group hover:bg-muted/80 transition-colors"
                        >
                          <div className="w-10 h-10 rounded bg-background flex items-center justify-center flex-shrink-0">
                            <Paperclip className="w-4 h-4 text-muted-foreground" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">
                              {file.name}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatFileSize(file.size)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAttachmentFiles(prev => prev.filter((_, i) => i !== index));
                            }}
                            className="flex-shrink-0 p-1 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 周期重复 */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                <Repeat className="inline w-4 h-4 mr-1" />
                {t('task.repeatLabel')}
              </label>
              <RecurrenceEditor value={recurrence} onChange={setRecurrence} />
            </div>
          </div>
        )}

        {/* 操作按钮 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
          <div className="text-xs text-muted-foreground">
            {t('quickAdd.shortcutHint', { shortcut: isMacOS ? '⌘' : 'Ctrl+' })}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 px-3.5 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('common.cancel')}
            </button>

            <button
              type="submit"
              aria-label={isSubmitting ? t('quickAdd.creatingAria') : t('quickAdd.createAria')}
              aria-busy={isSubmitting}
              disabled={!title.trim() || isSubmitting}
              className="shrink-0 px-5 py-2 bg-primary text-primary-foreground text-sm font-medium rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center space-x-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin"></div>
                  <span>{t('quickAdd.creating')}</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>{t('quickAdd.create')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
