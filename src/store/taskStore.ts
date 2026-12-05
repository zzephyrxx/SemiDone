import { t, tAppError } from '../i18n/runtime';
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { Task, TaskStats, CreateTaskRequest, UpdateTaskRequest, TaskFilter, RecurrenceRule, SortConfig } from '../types';
import { api } from '../api/tauri';
import { cloneSubtasksForRecurrence } from '../utils/subtasks';
import {
  getDueDateTimestamp,
  isTaskDueToday,
  isTaskOverdue,
  parseDueDate,
  toLocalDateKey,
  toLocalDateTimeString,
} from '../utils/dueDate';
import { toast } from 'sonner';

const completingTaskIds = new Set<string>();
const OVERVIEW_COLLAPSED_KEY = 'semidone-overview-collapsed';

function readOverviewCollapsed(): boolean {
  try { return localStorage.getItem(OVERVIEW_COLLAPSED_KEY) === 'true'; }
  catch { return false; }
}

// 本地计算任务统计（避免每次调用 Rust API）
export const computeLocalStats = (tasks: Task[], now: Date = new Date()): TaskStats => {
  let overdue = 0;
  let todayCount = 0;

  tasks.forEach(task => {
    if (isTaskOverdue(task, now)) {
      overdue++;
    }
    if (isTaskDueToday(task, now)) {
      todayCount++;
    }
  });

  return {
    total: tasks.length,
    completed: tasks.filter(t => t.completed).length,
    pending: tasks.filter(t => !t.completed).length,
    overdue,
    today: todayCount,
    highPriority: tasks.filter(t => t.priority === 'high').length,
    mediumPriority: tasks.filter(t => t.priority === 'medium').length,
    lowPriority: tasks.filter(t => t.priority === 'low').length,
  };
};

// 计算下一个周期日期
export const calculateNextDueDate = (currentDueDate: string, recurrence: RecurrenceRule): string => {
  const parsed = parseDueDate(currentDueDate);
  const current = parsed ? new Date(parsed.date.getTime()) : new Date(currentDueDate);
  const hasTime = parsed ? parsed.hasTime : true;
  if (!hasTime) {
    current.setHours(0, 0, 0, 0);
  }
  let next: Date;

  switch (recurrence.type) {
    case 'day':
      next = new Date(current);
      next.setDate(current.getDate() + recurrence.interval);
      break;
    case 'week': {
      // 按周重复：优先找当前周内后续日期；若没有，则跳到 interval 周后的目标周
      if (recurrence.daysOfWeek && recurrence.daysOfWeek.length > 0) {
        const targetDays = [...recurrence.daysOfWeek].sort((a, b) => a - b);
        const currentDay = current.getDay();

        const nextDayInCurrentWeek = targetDays.find(day => day > currentDay);
        if (nextDayInCurrentWeek !== undefined) {
          const daysUntilNext = nextDayInCurrentWeek - currentDay;
          next = new Date(current);
          next.setDate(current.getDate() + daysUntilNext);
        } else {
          const firstTargetDay = targetDays[0];
          const startOfCurrentWeek = new Date(current);
          startOfCurrentWeek.setDate(current.getDate() - currentDay);
          startOfCurrentWeek.setHours(0, 0, 0, 0);

          next = new Date(startOfCurrentWeek);
          next.setDate(startOfCurrentWeek.getDate() + recurrence.interval * 7 + firstTargetDay);
          next.setHours(current.getHours(), current.getMinutes(), current.getSeconds(), current.getMilliseconds());
        }
      } else {
        // 如果没有指定周几，则按 interval 周重复
        next = new Date(current);
        next.setDate(current.getDate() + recurrence.interval * 7);
      }
      break;
    }
    case 'month': {
      // 按月重复：支持多天选择
      if (recurrence.daysOfMonth && recurrence.daysOfMonth.length > 0) {
        const targetDays = [...recurrence.daysOfMonth].sort((a, b) => a - b);
        const currentDay = current.getDate();

        // 获取指定年月的天数
        const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

        // 从当前月份开始，按 interval 逐月查找
        next = new Date(current);
        let found = false;
        const year = next.getFullYear();
        const month = next.getMonth();

        for (let i = 0; i < 24 && !found; i++) {
          // 按 interval 个月递增
          const targetMonth = month + i * recurrence.interval;
          const targetYear = year + Math.floor(targetMonth / 12);
          const actualMonth = targetMonth % 12;

          // 检查这个月是否有目标日期
          const daysInThisMonth = getDaysInMonth(targetYear, actualMonth);
          // 在目标日期中找到第一个 <= 这个月最大天数的
          const validTarget = targetDays.find(d => d <= daysInThisMonth);

          if (validTarget !== undefined) {
            // 如果是当前月（i=0），找 > currentDay 的
            if (i === 0) {
              const nextTarget = targetDays.find(d => d > currentDay);
              if (nextTarget !== undefined) {
                next.setDate(nextTarget);
                found = true;
              }
              // 如果没找到，当前月没有更大的了，不found，继续循环
            } else {
              // 非当前月，用第一个有效的目标日期
              next.setFullYear(targetYear, actualMonth, validTarget);
              found = true;
            }
          }
        }

        // 如果没找到，兜底加 interval 个月
        if (!found) {
          next = new Date(current);
          next.setMonth(next.getMonth() + recurrence.interval);
        }
      } else {
        // 如果没有指定日期，按 interval 月重复
        next = new Date(current);
        next.setMonth(next.getMonth() + recurrence.interval);
      }
      break;
    }
    default:
      next = new Date(current);
      next.setDate(current.getDate() + recurrence.interval);
  }

  return hasTime ? toLocalDateTimeString(next) : toLocalDateKey(next);
};

interface TaskState {
  // 状态
  tasks: Task[];
  stats: TaskStats;
  loading: boolean;
  filter: TaskFilter;
  searchQuery: string;
  selectedTask: Task | null;
  filteredTasks: Task[];
  celebration: {
    show: boolean;
    message: string;
    isAllComplete: boolean;
  };
  editingTaskId: string | null;
  sortConfig: SortConfig;
  statsBarCollapsed: boolean;
  clockTick: number;

  // 操作
  loadTasks: () => Promise<void>;
  createTask: (request: CreateTaskRequest) => Promise<void>;
  updateTask: (id: string, updates: UpdateTaskRequest) => Promise<boolean | void>;
  deleteTask: (id: string) => Promise<void>;
  toggleTaskComplete: (id: string) => Promise<void>;
  setFilter: (filter: TaskFilter) => void;
  setSearchQuery: (query: string) => void;
  setSelectedTask: (task: Task | null) => void;
  refreshStats: () => Promise<void>;
  tickClock: () => void;
  showCelebration: (message: string, isAllComplete?: boolean) => void;
  hideCelebration: () => void;
  setEditingTaskId: (id: string | null) => void;
  setSortConfig: (config: SortConfig) => void;
  setStatsBarCollapsed: (collapsed: boolean) => void;
}

// 计算过滤后的待办列表
export const getFilteredTasks = (
  tasks: Task[],
  filter: TaskFilter,
  searchQuery: string,
  sortConfig: SortConfig,
  now: Date = new Date(),
): Task[] => {
  const trimmedQuery = searchQuery.trim().toLowerCase();
  const hasSearchQuery = trimmedQuery.length > 0;
  const { field, order } = sortConfig;
  const multiplier = order === 'asc' ? 1 : -1;
  const priorityOrder = { high: 3, medium: 2, low: 1 } as const;

  const filtered: Task[] = [];
  const pinned: Task[] = [];

  for (const task of tasks) {
    let matchesFilter = false;

    switch (filter) {
      case 'pending':
        matchesFilter = !task.completed;
        break;
      case 'completed':
        matchesFilter = task.completed;
        break;
      case 'overdue':
        matchesFilter = isTaskOverdue(task, now);
        break;
      case 'today':
        matchesFilter = isTaskDueToday(task, now);
        break;
      case 'all':
        matchesFilter = true;
        break;
      default:
        matchesFilter = !task.completed;
        break;
    }

    if (!matchesFilter) {
      continue;
    }

    if (hasSearchQuery) {
      const matchesSearch =
        task.title.toLowerCase().includes(trimmedQuery) ||
        (task.description?.toLowerCase().includes(trimmedQuery) ?? false) ||
        (task.subtasks?.some(subtask => subtask.title.toLowerCase().includes(trimmedQuery)) ?? false);

      if (!matchesSearch) {
        continue;
      }
    }

    if (task.isPinned) {
      pinned.push(task);
    } else {
      filtered.push(task);
    }
  }

  const getSortValue = (task: Task): number => {
    switch (field) {
      case 'dueDate':
        return getDueDateTimestamp(task.dueDate);
      case 'priority':
        return priorityOrder[task.priority || 'medium'];
      case 'createdAt':
        return new Date(task.createdAt).getTime();
      case 'updatedAt':
        return new Date(task.updatedAt).getTime();
      default:
        return 0;
    }
  };

  const sortTasks = (items: Task[]) => [...items].sort((a, b) => {
    const aValue = getSortValue(a);
    const bValue = getSortValue(b);
    return (aValue - bValue) * multiplier;
  });

  const sortedPinned = sortTasks(pinned);
  const sorted = sortTasks(filtered);
  const ordered = [...sortedPinned, ...sorted];
  // Completion groups take precedence over pinning; each group keeps the chosen sort.
  return filter === 'all'
    ? [...ordered.filter(task => !task.completed), ...ordered.filter(task => task.completed)]
    : ordered;
};

export const useTaskStore = create<TaskState>()(devtools(
  (set, get) => ({
    // 初始状态
    tasks: [],
    stats: {
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
      today: 0,
      highPriority: 0,
      mediumPriority: 0,
      lowPriority: 0,
    },
    loading: false,
    filter: 'pending',
    searchQuery: '',
    selectedTask: null,
    filteredTasks: [],
    celebration: {
      show: false,
      message: '',
      isAllComplete: false
    },
    editingTaskId: null,
    sortConfig: { field: 'createdAt', order: 'desc' },
    statsBarCollapsed: readOverviewCollapsed(),
    clockTick: 0,

    // 操作
    loadTasks: async () => {
      set({ loading: true });
      try {
        const response = await api.tasks.getTasks();
        if (response.success) {
          const state = get();
          const filteredTasks = getFilteredTasks(response.data, state.filter, state.searchQuery, state.sortConfig);
          set({ tasks: response.data, filteredTasks });
          get().refreshStats();
        } else {
          toast.error(tAppError(response.error, 'task.loadFailed'));
        }
      } catch (error) {
        console.error('Load tasks error:', error);
        toast.error(t('task.loadFailed'));
      } finally {
        set({ loading: false });
      }
    },
    
    createTask: async (request: CreateTaskRequest) => {
      try {
        const response = await api.tasks.createTask(request);
        if (response.success) {
          set(state => {
            const newTasks = [...state.tasks, response.data];
            const filteredTasks = getFilteredTasks(newTasks, state.filter, state.searchQuery, state.sortConfig);
            return { tasks: newTasks, filteredTasks };
          });
          get().refreshStats();
        } else {
          toast.error(tAppError(response.error, 'task.createFailed'));
        }
      } catch (error) {
        console.error('Create task error:', error);
        toast.error(t('task.createFailed'));
      }
    },
    
    updateTask: async (id: string, updates: UpdateTaskRequest) => {
      try {
        const response = await api.tasks.updateTask(id, updates);
        if (response.success && response.data) {
          set(state => {
            const newTasks = state.tasks.map(task =>
              task.id === id ? response.data! : task
            );
            const filteredTasks = getFilteredTasks(newTasks, state.filter, state.searchQuery, state.sortConfig);
            return { tasks: newTasks, filteredTasks };
          });
          get().refreshStats();
          return true;
        } else {
          toast.error(tAppError(response.error, 'task.updateFailed'));
          return false;
        }
      } catch (error) {
        console.error('Update task error:', error);
        toast.error(t('task.updateFailed'));
        return false;
      }
    },
    
    deleteTask: async (id: string) => {
      try {
        const response = await api.tasks.deleteTask(id);
        if (response.success) {
          set(state => {
            const newTasks = state.tasks.filter(task => task.id !== id);
            const filteredTasks = getFilteredTasks(newTasks, state.filter, state.searchQuery, state.sortConfig);
            return {
              tasks: newTasks,
              filteredTasks,
              selectedTask: state.selectedTask?.id === id ? null : state.selectedTask
            };
          });
          get().refreshStats();
        } else {
          toast.error(tAppError(response.error, 'task.deleteFailed'));
        }
      } catch (error) {
        console.error('Delete task error:', error);
        toast.error(t('task.deleteFailed'));
      }
    },
    
    toggleTaskComplete: async (id: string) => {
      const task = get().tasks.find(t => t.id === id);
      if (!task || completingTaskIds.has(id)) return;
      completingTaskIds.add(id);
      try {
      const wasCompleted = task.completed;

      // 处理循环任务：完成时创建下一个周期任务
      if (!wasCompleted && task.recurrence) {
        // 优先使用当前任务的截止日期作为基准日期，避免提前完成时重复生成同一天
        const fallbackBaseDate = toLocalDateKey(new Date());
        const baseDate = task.dueDate || fallbackBaseDate;
        // 计算下一个到期日
        const nextDueDate = calculateNextDueDate(baseDate, task.recurrence);

        // 创建新的周期任务
        const createNextRecurrenceTask = async () => {
          const nextSubtasks = cloneSubtasksForRecurrence(task.subtasks);
          const newTaskRequest: CreateTaskRequest = {
            title: task.title,
            description: task.description,
            priority: task.priority,
            dueDate: nextDueDate,
            attachments: task.attachments,
            ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
            recurrence: task.recurrence, // 子任务继承 recurrence，用于下次完成时创建再下一个
          };

          try {
            const response = await api.tasks.createTask(newTaskRequest);
            if (response.success && response.data) {
              set(state => {
                const newTasks = [...state.tasks, response.data!];
                const filteredTasks = getFilteredTasks(newTasks, state.filter, state.searchQuery, state.sortConfig);
                return { tasks: newTasks, filteredTasks };
              });
              return response.data;
            }
          } catch (error) {
            console.error('Failed to create the next recurring task:', error);
          }

          return null;
        };

        // 先完成当前任务（清除 recurrence 使其变成普通任务），再创建下一个
        await get().updateTask(id, { completed: true, recurrence: null, clearRecurrence: true });
        if (!get().tasks.find(item => item.id === id)?.completed) return;
        await createNextRecurrenceTask();
      } else {
        await get().updateTask(id, { completed: !task.completed });
      }

      if (!wasCompleted && get().tasks.find(item => item.id === id)?.completed) {
        const currentTasks = get().tasks;
        if (currentTasks.length > 0 && currentTasks.every(item => item.completed)) {
          get().showCelebration(t('task.allCompletedCelebration'), true);
        }
      }
      } finally { completingTaskIds.delete(id); }
    },
    
    setFilter: (filter: TaskFilter) => {
      set(state => {
        const filteredTasks = getFilteredTasks(state.tasks, filter, state.searchQuery, state.sortConfig);
        return { filter, filteredTasks };
      });
    },

    setSearchQuery: (searchQuery: string) => {
      set(state => {
        const filteredTasks = getFilteredTasks(state.tasks, state.filter, searchQuery, state.sortConfig);
        return { searchQuery, filteredTasks };
      });
    },

    setSortConfig: (sortConfig: SortConfig) => {
      set(state => {
        const filteredTasks = getFilteredTasks(state.tasks, state.filter, state.searchQuery, sortConfig);
        return { sortConfig, filteredTasks };
      });
    },

    setStatsBarCollapsed: (collapsed: boolean) => {
      set({ statsBarCollapsed: collapsed });
      try { localStorage.setItem(OVERVIEW_COLLAPSED_KEY, String(collapsed)); }
      catch { /* The toggle remains usable when local storage is unavailable. */ }
    },

    setSelectedTask: (selectedTask: Task | null) => {
      set({ selectedTask });
    },
    
    refreshStats: async () => {
      // 本地计算 stats，避免调用 Rust API
      const tasks = get().tasks;
      const stats = computeLocalStats(tasks);
      set({ stats });
    },

    tickClock: () => {
      const now = new Date();
      set(state => {
        const filteredTasks = getFilteredTasks(state.tasks, state.filter, state.searchQuery, state.sortConfig, now);
        const stats = computeLocalStats(state.tasks, now);
        return { clockTick: state.clockTick + 1, filteredTasks, stats };
      });
    },

    showCelebration: (message: string, isAllComplete = false) => {
      set({ celebration: { show: true, message, isAllComplete } });
    },

    hideCelebration: () => {
      set({ celebration: { show: false, message: '', isAllComplete: false } });
    },

    setEditingTaskId: (editingTaskId: string | null) => {
      set({ editingTaskId });
    },
  }),
  {
    name: 'task-store',
  }
));
