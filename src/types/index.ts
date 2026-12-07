// 待办优先级枚举
export type Priority = 'high' | 'medium' | 'low';

// 主题类型枚举
export type Theme = 'light' | 'dark';

// 折叠模式类型枚举
export type CollapseMode = 'expanded' | 'bar' | 'floating';

// 待办状态筛选类型
export type TaskFilter = 'all' | 'pending' | 'completed' | 'overdue' | 'today';

// 待办筛选类型（用于组件）
export type TaskFilterType = TaskFilter;

// 循环周期类型
export type RecurrenceType = 'day' | 'week' | 'month';

// 循环规则
export interface RecurrenceRule {
  type: RecurrenceType;
  interval: number; // 每隔 N 个 type
  // 按周重复时，指定周几（0=周日，1=周一...6=周六）
  daysOfWeek?: number[];
  // 按月重复时，指定几号（1-31），支持多天
  daysOfMonth?: number[];
}

// 周几的名称

// 附件数据结构
export interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
  data?: string; // Base64 encoded file data (legacy, for small files)
  path?: string; // File path relative to attachments directory (new)
  createdAt: string;
}

// 子任务数据结构
export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

// 待办数据结构
export interface Task {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  priority: Priority;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string; // 实际完成时间；旧数据缺失时兼容使用 updatedAt
  isPinned?: boolean; // 是否置顶显示；旧数据缺失时按未置顶处理
  attachments?: Attachment[];
  subtasks?: Subtask[];
  recurrence?: RecurrenceRule;  // 循环规则
  isRecurrenceChild?: boolean; // 是否是循环任务的子任务
  parentTaskId?: string;        // 父任务ID（用于标识循环任务的子任务）
  recurrenceChildCreated?: boolean; // 是否已创建过循环子任务（防止重复创建）
}

// 设置数据结构
export interface LiquidGlassSettings {
  enabled: boolean;
  blur: number;
  refraction: number;
  dispersion: boolean;
  /** Optional in older saved settings; normalized before rendering. */
  strength?: number;
  rimWidth?: number;
  magnify?: number;
  preset?: 'standard' | 'extreme';
}

export interface ZenModeSettings {
  enabled: boolean;
  active: boolean;
  fontSize: number;
  textColor: string;
  rowColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  rowOpacity: number;
}

export type LanguageSetting = 'system' | 'zh-CN' | 'en-US';

export type ResolvedLanguage = 'zh-CN' | 'en-US';

export type AppLanguage = 'zh' | 'en';

export type ZhFontId = 'system' | 'lxgw-wenkai' | 'heiti' | 'kaiti' | 'rounded';

export type EnFontId =
  | 'system'
  | 'inter'
  | 'lora'
  | 'jetbrains-mono'
  | 'system-classic'
  | 'system-serif'
  | 'system-mono';

export interface SceneFontSelection {
  zh: ZhFontId;
  en: EnFontId;
}

export type LegacyFontScenes = Partial<Record<'ui' | 'task' | 'zen' | 'numeric', Partial<SceneFontSelection>>>;

export interface FontConfig extends SceneFontSelection {
  numeric: EnFontId;
  /** Preserve scene choices that cannot all be represented by a shared font. */
  legacyScenes?: LegacyFontScenes;
}

export interface Settings {
  theme: Theme;
  accentColor?: string;
  fontScale?: number;
  fontConfig?: FontConfig;
  language?: LanguageSetting;
  animationsEnabled?: boolean;
  floatingBallAnimationEnabled?: boolean;
  windowShadowEnabled?: boolean;
  liquidGlass: LiquidGlassSettings;
  zenMode?: ZenModeSettings;
  // Read-only migration source for settings saved before the Zen rename.
  minimalMode?: Partial<ZenModeSettings>;
  notifications: boolean;
  autoSave: boolean;
  isPinned: boolean;
  isCollapsed: boolean;
  collapseMode: CollapseMode;    // 折叠模式：展开/条状/悬浮球
  useCapsuleMode: boolean;       // 是否启用胶囊模式
  username?: string;
  avatar?: string;
  isEdgeSnapped?: boolean;       // 是否吸附到边缘
  edgePosition?: 'left' | 'right'; // 吸附边缘位置
  autoStart?: boolean;            // 开机自启
  closeToTray?: boolean;          // 关闭窗口时保留在托盘；旧配置默认开启
  usageTrackingEnabled?: boolean; // 是否启用使用时长统计与记录；旧配置默认开启
  dataDir?: string;              // 自定义数据目录
}

// 创建待办的请求参数
export interface CreateTaskRequest {
  title: string;
  description?: string;
  priority?: Priority;
  dueDate?: string;
  attachments?: Attachment[];
  subtasks?: Subtask[];
  recurrence?: RecurrenceRule;
}

// 更新待办的请求参数
export interface UpdateTaskRequest {
  title?: string;
  description?: string;
  completed?: boolean;
  isPinned?: boolean;
  priority?: Priority;
  dueDate?: string;
  clearDueDate?: boolean;
  attachments?: Attachment[];
  subtasks?: Subtask[];
  recurrence?: RecurrenceRule | null;
  clearRecurrence?: boolean;
  isRecurrenceChild?: boolean;
  parentTaskId?: string;
  recurrenceChildCreated?: boolean;
}

// 待办统计信息
export interface TaskStats {
  total: number;
  completed: number;
  pending: number;
  overdue: number;
  today: number;
  highPriority: number;
  mediumPriority: number;
  lowPriority: number;
}

// API响应基础结构
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

// 使用时长记录
export interface UsageRecord {
  id: string;
  date: string; // YYYY-MM-DD格式
  startTime: number; // 时间戳
  endTime: number; // 时间戳
  duration: number; // 持续时长（分钟）
  type: 'active' | 'background'; // 使用类型
}

// 使用时长统计
export interface UsageStats {
  today: number; // 今日使用分钟数
  thisWeek: number; // 本周使用分钟数
  thisMonth: number; // 本月使用分钟数
  averageDaily: number; // 日平均使用分钟数
  totalSessions: number; // 总使用次数
  longestSession: number; // 最长单次使用分钟数
}

// 使用详情数据
export interface UsageDetail {
  date: string;
  totalMinutes: number;
  sessions: number;
  firstUse?: string; // 首次使用时间
  lastUse?: string; // 最后使用时间
}

// 番茄钟状态
export interface PomodoroState {
  isActive: boolean;
  currentMode: 'work' | 'break' | 'longBreak';
  timeLeft: number; // 剩余秒数
  cycle: number; // 当前循环次数
  workDuration: number; // 工作时长（分钟）
  breakDuration: number; // 短休息时长（分钟）
  longBreakDuration: number; // 长休息时长（分钟）
  cyclesBeforeLongBreak: number; // 长休息前的循环次数
}

// 使用数据的统一持久化文档。schemaVersion 用于后续 5.x 数据迁移。
export interface UsagePersistedData {
  schemaVersion: 1;
  usageRecords: UsageRecord[];
  weeklyUsage: Record<string, number>;
  monthlyUsage: Record<string, number>;
  dailyStartDate: string | null;
  dailyStartTime: number;
  pomodoro: PomodoroState;
}

// 排序字段
export type SortField = 'dueDate' | 'priority' | 'createdAt' | 'updatedAt';

// 排序方向
export type SortOrder = 'asc' | 'desc';

// 排序配置
export interface SortConfig {
  field: SortField;
  order: SortOrder;
}

// Tauri命令响应类型
export type TasksResponse = ApiResponse<Task[]>;
export type TaskResponse = ApiResponse<Task>;
export type SettingsResponse = ApiResponse<Settings>;
export type StatsResponse = ApiResponse<TaskStats>;
export type UsageResponse = ApiResponse<UsageRecord[]>;
export type UsageStatsResponse = ApiResponse<UsageStats>;

export * from './sync';
