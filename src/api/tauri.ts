import { getResolvedLanguage, t } from '../i18n/runtime';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  ActivePairingHost,
  ApiResponse,
  CreateTaskRequest,
  DiscoveredPeer,
  Settings,
  SyncMode,
  SyncStatusSnapshot,
  Task,
  TaskStats,
  UpdateTaskRequest,
  UsagePersistedData,
} from '../types';
import * as localStorageApi from './localStorage';

const isTauriAvailable = isTauri();
export const isDesktopRuntime = isTauriAvailable;
type InvokeArgs = Record<string, unknown>;

function commandError(command: string, error: unknown): string {
  const message = t('api.invokeFailed', { command });
  const detail = error instanceof Error ? error.message : String(error);
  return getResolvedLanguage() === 'zh-CN' ? `${message}: ${detail}` : message;
}

async function invokeWithBrowserFallback<T>(
  command: string,
  args: InvokeArgs | undefined,
  browserFallback: () => Promise<ApiResponse<T>>,
): Promise<ApiResponse<T>> {
  if (!isTauriAvailable) return browserFallback();

  try {
    return await invoke<ApiResponse<T>>(command, args);
  } catch (error) {
    console.error(`Tauri command ${command} failed:`, error);
    return { success: false, error: commandError(command, error) };
  }
}

async function invokeDesktopOnly<T>(command: string, args?: InvokeArgs): Promise<ApiResponse<T>> {
  if (!isTauriAvailable) {
    return { success: false, error: t('api.desktopOnly') };
  }

  try {
    return await invoke<ApiResponse<T>>(command, args);
  } catch (error) {
    console.error(`Tauri command ${command} failed:`, error);
    return { success: false, error: commandError(command, error) };
  }
}

export const taskApi = {
  getTasks: () => invokeWithBrowserFallback<Task[]>(
    'get_tasks',
    undefined,
    () => localStorageApi.taskApi.getTasks(),
  ),

  createTask: (request: CreateTaskRequest) => invokeWithBrowserFallback<Task>(
    'create_task',
    { request },
    () => localStorageApi.taskApi.createTask(request),
  ),

  updateTask: (id: string, updates: UpdateTaskRequest) => invokeWithBrowserFallback<Task | null>(
    'update_task',
    { id, updates },
    () => localStorageApi.taskApi.updateTask(id, updates),
  ),

  deleteTask: (id: string) => invokeWithBrowserFallback<boolean>(
    'delete_task',
    { id },
    () => localStorageApi.taskApi.deleteTask(id),
  ),

  getTaskStats: () => invokeWithBrowserFallback<TaskStats>(
    'get_task_stats',
    undefined,
    () => localStorageApi.taskApi.getTaskStats(),
  ),
};

export const settingsApi = {
  getSettings: () => invokeWithBrowserFallback<Settings>(
    'get_settings',
    undefined,
    () => localStorageApi.settingsApi.getSettings(),
  ),

  updateSettings: (settings: Settings) => invokeWithBrowserFallback<boolean>(
    'update_settings',
    { settings },
    () => localStorageApi.settingsApi.updateSettings(settings),
  ),
};

export const usageApi = {
  getUsageData: () => invokeWithBrowserFallback<UsagePersistedData | null>(
    'get_usage_data',
    undefined,
    () => localStorageApi.usageApi.getUsageData(),
  ),

  saveUsageData: (usageData: UsagePersistedData, pomodoroOnly = false) => invokeWithBrowserFallback<boolean>(
    'save_usage_data',
    { usageData, pomodoroOnly },
    () => localStorageApi.usageApi.saveUsageData(usageData, pomodoroOnly),
  ),

  clearUsageData: () => invokeWithBrowserFallback<boolean>(
    'clear_usage_data',
    undefined,
    () => localStorageApi.usageApi.clearUsageData(),
  ),
};

export const dataApi = {
  exportData: () => invokeWithBrowserFallback<string>(
    'export_data',
    undefined,
    () => localStorageApi.dataApi.exportData(),
  ),

  importData: (jsonData: string) => invokeWithBrowserFallback<boolean>(
    'import_data',
    { jsonData },
    () => localStorageApi.dataApi.importData(jsonData),
  ),

  clearAllData: () => invokeWithBrowserFallback<boolean>(
    'clear_all_data',
    undefined,
    () => localStorageApi.dataApi.clearAllData(),
  ),
};

export const autostartApi = {
  getAutostartEnabled: () => invokeDesktopOnly<boolean>('get_autostart_enabled'),
  setAutostartEnabled: (enabled: boolean) => invokeDesktopOnly<boolean>(
    'set_autostart_enabled',
    { enabled },
  ),
};

export const attachmentApi = {
  saveAttachment: (
    taskId: string,
    attachmentId: string,
    fileName: string,
    fileData: string,
  ) => invokeDesktopOnly<string>('save_attachment', {
    taskId,
    attachmentId,
    fileName,
    fileData,
  }),

  getAttachmentPath: (relativePath: string) => invokeDesktopOnly<string>(
    'get_attachment_path',
    { relativePath },
  ),

  getAttachmentAsBase64: (relativePath: string) => invokeDesktopOnly<string>(
    'get_attachment_as_base64',
    { relativePath },
  ),

  deleteAttachment: (relativePath: string) => invokeDesktopOnly<boolean>(
    'delete_attachment',
    { relativePath },
  ),

  deleteTaskAttachments: (taskId: string) => invokeDesktopOnly<boolean>(
    'delete_task_attachments',
    { taskId },
  ),

  openFileByPath: (filePath: string) => invokeDesktopOnly<boolean>(
    'open_file_by_path',
    { filePath },
  ),

  openFileWithSystem: (fileName: string, fileData: string, fileType: string) =>
    invokeDesktopOnly<boolean>('open_file_with_system', {
      fileName,
      fileData,
      fileType,
    }),

  openFolderInExplorer: (folderPath: string) => invokeDesktopOnly<boolean>(
    'open_folder_in_explorer',
    { folderPath },
  ),
};

export const dataDirApi = {
  getDataDir: () => invokeDesktopOnly<string>('get_data_dir_path'),
  setDataDir: (path: string) => invokeDesktopOnly<boolean>('set_data_dir', { path }),
  migrateDataDir: (newPath: string) => invokeDesktopOnly<boolean>('migrate_data_dir', { newPath }),
};

export const syncApi = {
  getStatus: () => invokeDesktopOnly<SyncStatusSnapshot>('get_sync_status'),
  setEnabled: (enabled: boolean) => invokeDesktopOnly<SyncStatusSnapshot>('set_sync_enabled', { enabled }),
  setMode: (mode: SyncMode) => invokeDesktopOnly<SyncStatusSnapshot>('set_sync_mode', { mode }),
  setDeviceName: (deviceName: string) => invokeDesktopOnly<SyncStatusSnapshot>('set_sync_device_name', { deviceName }),
  startPairingHost: () => invokeDesktopOnly<ActivePairingHost>('start_pairing_host'),
  cancelPairingHost: () => invokeDesktopOnly<SyncStatusSnapshot>('cancel_pairing_host'),
  startPeerDiscovery: () => invokeDesktopOnly<DiscoveredPeer[]>('start_peer_discovery'),
  stopPeerDiscovery: () => invokeDesktopOnly<boolean>('stop_peer_discovery'),
  listDiscoveredPeers: () => invokeDesktopOnly<DiscoveredPeer[]>('list_discovered_peers'),
  pairWithPeer: (addr: string, pin: string) => invokeDesktopOnly<SyncStatusSnapshot>('pair_with_peer', { addr, pin }),
  triggerManualSync: () => invokeDesktopOnly<SyncStatusSnapshot>('trigger_manual_sync'),
  unpairPeer: (deviceId: string) => invokeDesktopOnly<SyncStatusSnapshot>('unpair_peer', { deviceId }),
};

export const api = {
  tasks: taskApi,
  settings: settingsApi,
  usage: usageApi,
  data: dataApi,
  autostart: autostartApi,
  attachment: attachmentApi,
  dataDir: dataDirApi,
  sync: syncApi,
};

export default api;
