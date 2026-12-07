import type { Task, Settings, CreateTaskRequest, UpdateTaskRequest, TaskStats, ApiResponse, Theme, UsagePersistedData } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { DEFAULT_LIQUID_GLASS_SETTINGS, normalizeGlassPresetSettings } from '../utils/liquidGlassSettings';
import { DEFAULT_ZEN_MODE_SETTINGS, normalizeZenModeSettings } from '../utils/zenModeSettings';
import { normalizeAccentColor } from '../utils/accentColor';
import { normalizeFontScale } from '../utils/interfaceSettings';
import { normalizeLanguageSetting, t } from '../i18n/runtime';
import { cloneDefaultFontConfig, normalizeFontConfig } from '../utils/fontConfig';
import { normalizeSubtasks } from '../utils/subtasks';
import { isTaskDueToday, isTaskOverdue } from '../utils/dueDate';
import { isAppStore } from '../platform/distribution';

// localStorage键名常量
const STORAGE_KEYS = {
  TASKS: 'windows-todo-tasks',
  SETTINGS: 'windows-todo-settings',
  USAGE: 'semidone-usage-data',
} as const;

// 默认设置
const DEFAULT_SETTINGS: Settings = {
  theme: 'light' as Theme,
  fontScale: 100,
  fontConfig: cloneDefaultFontConfig(),
  language: 'system',
  animationsEnabled: true,
  floatingBallAnimationEnabled: true,
  windowShadowEnabled: isAppStore,
  liquidGlass: { ...DEFAULT_LIQUID_GLASS_SETTINGS },
  zenMode: { ...DEFAULT_ZEN_MODE_SETTINGS },
  notifications: true,
  autoSave: true,
  isPinned: false,
  isCollapsed: false,
  collapseMode: 'expanded',
  useCapsuleMode: false,
  closeToTray: true,
  usageTrackingEnabled: true,
};

// 辅助函数：安全的JSON解析
function safeJsonParse<T>(json: string | null, defaultValue: T): T {
  if (!json) return defaultValue;
  try {
    return JSON.parse(json);
  } catch {
    return defaultValue;
  }
}

function removeRetiredWindowSettings(settings: Settings): Settings {
  const current: Settings & { transparentEnabled?: unknown; transparentLevel?: unknown } = { ...settings };
  delete current.transparentEnabled;
  delete current.transparentLevel;
  return current;
}

// 辅助函数：创建API响应
function createResponse<T>(data: T, success: boolean = true, error?: string): ApiResponse<T> {
  return {
    success,
    data: success ? data : undefined,
    error: success ? undefined : error,
  };
}

// 待办相关API
export const taskApi = {
  // 获取所有待办
  async getTasks(): Promise<ApiResponse<Task[]>> {
    try {
      const tasksJson = localStorage.getItem(STORAGE_KEYS.TASKS);
      const tasks = safeJsonParse(tasksJson, []);
      return createResponse(tasks);
    } catch {
      return createResponse([], false, t('task.loadFailed'));
    }
  },

  // 创建新待办
  async createTask(request: CreateTaskRequest): Promise<ApiResponse<Task>> {
    try {
      const tasksJson = localStorage.getItem(STORAGE_KEYS.TASKS);
      const tasks = safeJsonParse(tasksJson, []);
      
      const now = new Date().toISOString();
      const normalizedSubtasks = normalizeSubtasks(request.subtasks, now);
      const newTask: Task = {
        id: uuidv4(),
        title: request.title,
        description: request.description || '',
        completed: false,
        isPinned: false,
        priority: request.priority || 'medium',
        dueDate: request.dueDate,
        createdAt: now,
        updatedAt: now,
        attachments: request.attachments || [],
        ...(normalizedSubtasks.length > 0 ? { subtasks: normalizedSubtasks } : {}),
        recurrence: request.recurrence,
      };
      
      tasks.push(newTask);
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
      
      return createResponse(newTask);
    } catch {
      return createResponse({} as Task, false, t('task.createFailed'));
    }
  },

  // 更新待办
  async updateTask(id: string, updates: UpdateTaskRequest): Promise<ApiResponse<Task | null>> {
    try {
      const tasksJson = localStorage.getItem(STORAGE_KEYS.TASKS);
      const tasks = safeJsonParse(tasksJson, []);
      
      const taskIndex = tasks.findIndex((task: Task) => task.id === id);
      if (taskIndex === -1) {
        return createResponse(null, false, t('api.taskNotFound'));
      }

      const { clearDueDate, clearRecurrence, subtasks: incomingSubtasks, ...normalizedUpdates } = updates;
      if (clearDueDate) normalizedUpdates.dueDate = undefined;
      if (clearRecurrence) {
        normalizedUpdates.recurrence = undefined;
      }

      const existingTask = tasks[taskIndex] as Task;
      const now = new Date().toISOString();
      let completedAt = existingTask.completedAt;
      if (updates.completed === true) {
        completedAt = existingTask.completed
          ? existingTask.completedAt ?? existingTask.updatedAt
          : now;
      } else if (updates.completed === false) {
        completedAt = undefined;
      } else if (existingTask.completed && !completedAt) {
        completedAt = existingTask.updatedAt;
      }

      let nextSubtasks = existingTask.subtasks;
      if (incomingSubtasks !== undefined) {
        const normalized = normalizeSubtasks(incomingSubtasks, now);
        nextSubtasks = normalized.length > 0 ? normalized : undefined;
      }

      const updatedTask: Task = {
        ...existingTask,
        ...normalizedUpdates,
        subtasks: nextSubtasks,
        completedAt,
        updatedAt: now,
      };
      if (!completedAt) delete updatedTask.completedAt;
      if (!nextSubtasks) delete updatedTask.subtasks;
      
      tasks[taskIndex] = updatedTask;
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
      
      return createResponse(updatedTask);
    } catch {
      return createResponse(null, false, t('task.updateFailed'));
    }
  },

  // 删除待办
  async deleteTask(id: string): Promise<ApiResponse<boolean>> {
    try {
      const tasksJson = localStorage.getItem(STORAGE_KEYS.TASKS);
      const tasks = safeJsonParse(tasksJson, []);
      
      const filteredTasks = tasks.filter((task: Task) => task.id !== id);
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(filteredTasks));
      
      return createResponse(true);
    } catch {
      return createResponse(false, false, t('task.deleteFailed'));
    }
  },

  // 获取待办统计
  async getTaskStats(): Promise<ApiResponse<TaskStats>> {
    try {
      const tasksJson = localStorage.getItem(STORAGE_KEYS.TASKS);
      const tasks = safeJsonParse(tasksJson, []);
      
      const now = new Date();
      
      const stats: TaskStats = {
        total: tasks.length,
        completed: tasks.filter((task: Task) => task.completed).length,
        pending: tasks.filter((task: Task) => !task.completed).length,
        overdue: tasks.filter((task: Task) => isTaskOverdue(task, now)).length,
        today: tasks.filter((task: Task) => isTaskDueToday(task, now)).length,
        highPriority: tasks.filter((task: Task) => task.priority === 'high').length,
        mediumPriority: tasks.filter((task: Task) => task.priority === 'medium').length,
        lowPriority: tasks.filter((task: Task) => task.priority === 'low').length,
      };
      
      return createResponse(stats);
    } catch {
      return createResponse({ total: 0, completed: 0, pending: 0, overdue: 0, today: 0, highPriority: 0, mediumPriority: 0, lowPriority: 0 }, false, t('api.statsFailed'));
    }
  },
};

// 设置相关API
export const settingsApi = {
  // 获取设置
  async getSettings(): Promise<ApiResponse<Settings>> {
    try {
      const settingsJson = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      const storedSettings = removeRetiredWindowSettings(safeJsonParse(settingsJson, DEFAULT_SETTINGS));
      const { minimalMode: legacyZenMode, ...currentSettings } = storedSettings;
      const settings = {
        ...DEFAULT_SETTINGS,
        ...currentSettings,
        liquidGlass: normalizeGlassPresetSettings(storedSettings.liquidGlass),
        zenMode: normalizeZenModeSettings(currentSettings.zenMode ?? legacyZenMode),
        accentColor: normalizeAccentColor(currentSettings.accentColor),
        closeToTray: currentSettings.closeToTray !== false,
        fontScale: normalizeFontScale(currentSettings.fontScale),
        fontConfig: normalizeFontConfig(currentSettings.fontConfig),
        language: normalizeLanguageSetting(currentSettings.language),
        animationsEnabled: currentSettings.animationsEnabled !== false,
        floatingBallAnimationEnabled: currentSettings.floatingBallAnimationEnabled !== false,
        usageTrackingEnabled: currentSettings.usageTrackingEnabled !== false,
      };
      return createResponse(settings);
    } catch {
      return createResponse(DEFAULT_SETTINGS, false, t('api.settingsLoadFailed'));
    }
  },

  // 更新设置
  async updateSettings(settings: Settings): Promise<ApiResponse<boolean>> {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(removeRetiredWindowSettings(settings)));
      return createResponse(true);
    } catch {
      return createResponse(false, false, t('settingsStore.saveFailed'));
    }
  },
};

export const usageApi = {
  async getUsageData(): Promise<ApiResponse<UsagePersistedData | null>> {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.USAGE);
      const usageData: UsagePersistedData | null = raw === null ? null : JSON.parse(raw);
      return createResponse(usageData);
    } catch {
      return createResponse(null, false, t('api.usageLoadFailed'));
    }
  },

  async saveUsageData(data: UsagePersistedData, pomodoroOnly = false): Promise<ApiResponse<boolean>> {
    try {
      const raw = pomodoroOnly ? localStorage.getItem(STORAGE_KEYS.USAGE) : null;
      const existing: UsagePersistedData | null = raw === null ? null : JSON.parse(raw);
      localStorage.setItem(STORAGE_KEYS.USAGE, JSON.stringify(existing ? { ...existing, pomodoro: data.pomodoro } : data));
      return createResponse(true);
    } catch {
      return createResponse(false, false, t('api.usageSaveFailed'));
    }
  },

  async clearUsageData(): Promise<ApiResponse<boolean>> {
    try {
      localStorage.removeItem(STORAGE_KEYS.USAGE);
      return createResponse(true);
    } catch {
      return createResponse(false, false, t('api.usageClearFailed'));
    }
  },
};

// 数据管理API
export const dataApi = {
  // 导出数据
  async exportData(): Promise<ApiResponse<string>> {
    try {
      const tasksJson = localStorage.getItem(STORAGE_KEYS.TASKS) || '[]';
      const settingsJson = localStorage.getItem(STORAGE_KEYS.SETTINGS) || JSON.stringify(DEFAULT_SETTINGS);
      
      const exportData = {
        tasks: JSON.parse(tasksJson),
        settings: removeRetiredWindowSettings(JSON.parse(settingsJson)),
        exportDate: new Date().toISOString(),
      };
      
      return createResponse(JSON.stringify(exportData, null, 2));
    } catch {
      return createResponse('', false, t('api.exportFailed'));
    }
  },

  // 导入数据
  async importData(jsonData: string): Promise<ApiResponse<boolean>> {
    try {
      const data = JSON.parse(jsonData);
      const now = new Date().toISOString();
      const sanitizeTasks = (rawTasks: Task[]): Task[] =>
        rawTasks.map((task) => {
          if (!Array.isArray(task.subtasks)) return task;
          const normalized = normalizeSubtasks(task.subtasks, now);
          if (normalized.length > 0) {
            return { ...task, subtasks: normalized };
          }
          const cleanedTask: Task = { ...task };
          delete cleanedTask.subtasks;
          return cleanedTask;
        });

      if (Array.isArray(data)) {
        localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(sanitizeTasks(data)));
      } else if (Array.isArray(data?.tasks)) {
        localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(sanitizeTasks(data.tasks)));
      }

      if (data && !Array.isArray(data) && data.settings) {
        const settings = removeRetiredWindowSettings(data.settings);
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      }

      return createResponse(true);
    } catch {
      return createResponse(false, false, t('api.importFailed'));
    }
  },

  // 清空所有数据
  async clearAllData(): Promise<ApiResponse<boolean>> {
    try {
      localStorage.removeItem(STORAGE_KEYS.TASKS);
      localStorage.removeItem(STORAGE_KEYS.SETTINGS);
      return createResponse(true);
    } catch {
      return createResponse(false, false, t('settings.clearDataFailed'));
    }
  },
};

// 统一的API对象
export const api = {
  tasks: taskApi,
  settings: settingsApi,
  usage: usageApi,
  data: dataApi,
};

export default api;
