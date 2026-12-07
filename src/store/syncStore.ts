import { create } from 'zustand';
import { isTauri } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { api } from '../api/tauri';
import { t, tAppError } from '../i18n/runtime';
import { useTaskStore } from './taskStore';
import type {
  ActivePairingHost,
  DiscoveredPeer,
  SyncMode,
  SyncNoticeEvent,
  SyncStatusSnapshot,
  SyncTasksMergedEvent,
} from '../types';

export type SyncModalStep = 'overview' | 'choose-role' | 'connect-peer' | 'show-pin';
export type SyncFeedbackTone = 'neutral' | 'success' | 'warning' | 'error';

export interface SyncInlineFeedback {
  text: string;
  tone: SyncFeedbackTone;
  command?: string;
}

export function buildWindowsFirewallCommand(addr?: string): string {
  const portMatch = addr?.trim().match(/:(\d+)$/);
  const parsedPort = portMatch ? Number(portMatch[1]) : 47821;
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 47821;
  return `New-NetFirewallRule -DisplayName "SemiDone LAN Sync" -Direction Inbound -Protocol TCP -LocalPort ${port} -Action Allow`;
}

export const DEFAULT_SYNC_STATUS: SyncStatusSnapshot = {
  enabled: false,
  mode: 'auto',
  deviceId: '',
  deviceName: '',
  platform: 'unknown',
  listenPort: null,
  localAddrs: [],
  peer: null,
  connectionState: 'disabled',
  lastSyncAt: null,
  isSyncing: false,
  hasPendingChanges: false,
  activePairingHost: null,
  lastError: null,
};

const CLOUD_PILL_DURATION_MS = 2200;

interface SyncStoreState {
  status: SyncStatusSnapshot;
  discoveredPeers: DiscoveredPeer[];
  initialized: boolean;
  busy: boolean;
  pairingBusy: boolean;
  isModalOpen: boolean;
  modalStep: SyncModalStep;
  inlineFeedback: SyncInlineFeedback | null;
  cloudPillFeedback: SyncInlineFeedback | null;
  hasStickyIssue: boolean;
  remoteTaskUpdates: Record<string, number>;

  init: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  openModal: (step?: SyncModalStep) => void;
  closeModal: () => void;
  setModalStep: (step: SyncModalStep) => void;
  clearInlineFeedback: () => void;
  showCloudPillFeedback: (text: string, tone: SyncFeedbackTone, durationMs?: number) => void;

  setEnabled: (enabled: boolean) => Promise<boolean>;
  setMode: (mode: SyncMode) => Promise<boolean>;
  setDeviceName: (deviceName: string) => Promise<boolean>;
  startPairingHost: () => Promise<ActivePairingHost | null>;
  cancelPairingHost: () => Promise<void>;
  startDiscovery: () => Promise<void>;
  stopDiscovery: () => Promise<void>;
  pairWithPeer: (addr: string, pin: string) => Promise<boolean>;
  triggerManualSync: () => Promise<boolean>;
  unpairPeer: (deviceId: string) => Promise<boolean>;
  acknowledgeRemoteTaskUpdate: (taskId: string) => void;
}

let unlisteners: UnlistenFn[] = [];
let listeningStarted = false;
let cloudPillTimer: ReturnType<typeof setTimeout> | null = null;

function isOfflineErrorText(raw?: string): boolean {
  if (!raw) return false;
  return /离线|不可达|超时|offline|unreachable|timed out|timeout|refused/i.test(raw);
}

function isTimeoutErrorText(raw?: string): boolean {
  if (!raw) return false;
  return /连接超时|timed out|timeout/i.test(raw);
}

export const useSyncStore = create<SyncStoreState>((set, get) => ({
  status: DEFAULT_SYNC_STATUS,
  discoveredPeers: [],
  initialized: false,
  busy: false,
  pairingBusy: false,
  isModalOpen: false,
  modalStep: 'overview',
  inlineFeedback: null,
  cloudPillFeedback: null,
  hasStickyIssue: false,
  remoteTaskUpdates: {},

  clearInlineFeedback: () => {
    set({ inlineFeedback: null });
  },

  showCloudPillFeedback: (text, tone, durationMs = CLOUD_PILL_DURATION_MS) => {
    if (cloudPillTimer) {
      clearTimeout(cloudPillTimer);
      cloudPillTimer = null;
    }
    set({ cloudPillFeedback: { text, tone } });
    cloudPillTimer = setTimeout(() => {
      cloudPillTimer = null;
      set({ cloudPillFeedback: null });
    }, durationMs);
  },

  init: async () => {
    if (!isTauri()) {
      set({ initialized: true });
      return;
    }

    if (!listeningStarted) {
      listeningStarted = true;
      try {
        const unlistenState = await listen<SyncStatusSnapshot>('sync://state-changed', (event) => {
          const next = event.payload;
          set((state) => {
            const recoveredOnline =
              next.connectionState === 'online' &&
              !next.lastError &&
              (state.status.connectionState === 'offline' ||
                (Boolean(next.lastSyncAt) && next.lastSyncAt !== state.status.lastSyncAt));
            return {
              status: next,
              hasStickyIssue:
                !next.enabled || !next.peer || recoveredOnline ? false : state.hasStickyIssue,
              modalStep:
                next.peer &&
                (state.modalStep === 'choose-role' ||
                  state.modalStep === 'show-pin' ||
                  state.modalStep === 'connect-peer')
                  ? 'overview'
                  : state.modalStep,
            };
          });
        });
        const unlistenPeers = await listen<DiscoveredPeer[]>('sync://discovered-peers', (event) => {
          set({ discoveredPeers: event.payload });
        });
        const unlistenMerged = await listen<SyncTasksMergedEvent>('sync://tasks-merged', (event) => {
          const { updatedTaskIds, skippedLargeAttachments } = event.payload;
          const now = Date.now();
          set((state) => {
            const nextMap = { ...state.remoteTaskUpdates };
            for (const id of updatedTaskIds) {
              nextMap[id] = now;
            }
            return {
              remoteTaskUpdates: updatedTaskIds.length > 0 ? nextMap : state.remoteTaskUpdates,
              hasStickyIssue: skippedLargeAttachments.length > 0 ? true : false,
            };
          });
          void useTaskStore.getState().loadTasks();
        });
        const unlistenNotice = await listen<SyncNoticeEvent>('sync://notice', (event) => {
          const notice = event.payload;
          switch (notice.code) {
            case 'paired_success':
              set({
                hasStickyIssue: false,
                inlineFeedback: {
                  text: t('sync.toast.pairedSuccess', { device: notice.deviceName || '' }),
                  tone: 'success',
                },
              });
              get().showCloudPillFeedback(t('sync.pill.paired'), 'success');
              break;
            case 'peer_unpaired':
              set({
                hasStickyIssue: false,
                inlineFeedback: {
                  text: t('sync.toast.peerUnpaired', { device: notice.deviceName || '' }),
                  tone: 'warning',
                },
              });
              get().showCloudPillFeedback(t('sync.pill.unpaired'), 'warning', 2600);
              break;
            case 'pairing_locked':
              set({
                inlineFeedback: {
                  text: t('sync.toast.pairingLocked'),
                  tone: 'warning',
                },
              });
              break;
            case 'version_incompatible':
              set({
                hasStickyIssue: true,
                inlineFeedback: {
                  text: t('sync.toast.versionIncompatible', { version: notice.detail || '' }),
                  tone: 'error',
                },
              });
              get().showCloudPillFeedback(t('sync.pill.versionIncompatible'), 'error', 3000);
              break;
            case 'attachments_skipped_too_large':
              set({
                hasStickyIssue: true,
                inlineFeedback: {
                  text: t('sync.toast.attachmentsSkippedTooLarge', {
                    count: String(notice.count ?? 1),
                  }),
                  tone: 'warning',
                },
              });
              get().showCloudPillFeedback(t('sync.pill.attachmentsSkipped'), 'warning', 2600);
              break;
            default:
              if (notice.detail) {
                const tone: SyncFeedbackTone =
                  notice.level === 'error'
                    ? 'error'
                    : notice.level === 'warning'
                      ? 'warning'
                      : notice.level === 'success'
                        ? 'success'
                        : 'neutral';
                set((state) => ({
                  hasStickyIssue: tone === 'error' ? true : state.hasStickyIssue,
                  inlineFeedback: { text: notice.detail ?? '', tone },
                }));
              }
              break;
          }
        });
        unlisteners = [unlistenState, unlistenPeers, unlistenMerged, unlistenNotice];
      } catch (error) {
        listeningStarted = false;
        console.warn('[SyncStore] Failed to attach Tauri sync event listeners:', error);
      }
    }

    await get().refreshStatus();
    set({ initialized: true });
  },

  refreshStatus: async () => {
    if (!isTauri()) return;
    const response = await api.sync.getStatus();
    if (response.success && response.data) {
      set({ status: response.data });
    }
  },

  openModal: (step) => {
    const { status } = get();
    const resolvedStep: SyncModalStep =
      step ?? (status.peer ? 'overview' : 'choose-role');
    set({ isModalOpen: true, modalStep: resolvedStep, inlineFeedback: null });
  },

  closeModal: () => {
    const { status } = get();
    set({ isModalOpen: false, inlineFeedback: null });
    if (isTauri()) {
      void api.sync.stopPeerDiscovery();
      if (status.activePairingHost) {
        void api.sync.cancelPairingHost().then((res) => {
          if (res.success && res.data) {
            set({ status: res.data });
          }
        });
      }
    }
  },

  setModalStep: (step) => {
    set({ modalStep: step, inlineFeedback: null });
  },

  setEnabled: async (enabled) => {
    if (!isTauri()) {
      set({
        inlineFeedback: { text: t('sync.desktopOnly'), tone: 'neutral' },
      });
      return false;
    }
    set({ busy: true, inlineFeedback: null });
    try {
      const response = await api.sync.setEnabled(enabled);
      if (response.success && response.data) {
        const nextStatus = response.data;
        set({
          status: nextStatus,
          hasStickyIssue: enabled ? get().hasStickyIssue : false,
        });
        if (enabled && !nextStatus.peer) {
          set({ isModalOpen: true, modalStep: 'choose-role', inlineFeedback: null });
        }
        return true;
      }
      set({
        inlineFeedback: {
          text: tAppError(response.error, 'sync.toast.enableFailed'),
          tone: 'error',
        },
      });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  setMode: async (mode) => {
    if (!isTauri()) return false;
    set({ busy: true, inlineFeedback: null });
    try {
      const response = await api.sync.setMode(mode);
      if (response.success && response.data) {
        set({ status: response.data });
        return true;
      }
      set({
        inlineFeedback: {
          text: tAppError(response.error, 'sync.toast.modeFailed'),
          tone: 'error',
        },
      });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  setDeviceName: async (deviceName) => {
    if (!isTauri()) return false;
    const trimmed = deviceName.trim();
    if (!trimmed) return false;
    set({ inlineFeedback: null });
    const response = await api.sync.setDeviceName(trimmed);
    if (response.success && response.data) {
      set({ status: response.data });
      return true;
    }
    set({
      inlineFeedback: {
        text: tAppError(response.error, 'sync.toast.renameFailed'),
        tone: 'error',
      },
    });
    return false;
  },

  startPairingHost: async () => {
    if (!isTauri()) return null;
    set({ pairingBusy: true, inlineFeedback: null });
    try {
      const response = await api.sync.startPairingHost();
      if (response.success && response.data) {
        const host = response.data;
        set((state) => ({
          status: { ...state.status, activePairingHost: host },
        }));
        return host;
      }
      set({
        inlineFeedback: {
          text: tAppError(response.error, 'sync.toast.pairingStartFailed'),
          tone: 'error',
        },
      });
      return null;
    } finally {
      set({ pairingBusy: false });
    }
  },

  cancelPairingHost: async () => {
    if (!isTauri()) return;
    const response = await api.sync.cancelPairingHost();
    if (response.success && response.data) {
      set({ status: response.data });
    }
  },

  startDiscovery: async () => {
    if (!isTauri()) return;
    const response = await api.sync.startPeerDiscovery();
    if (response.success && response.data) {
      set({ discoveredPeers: response.data });
    }
  },

  stopDiscovery: async () => {
    if (!isTauri()) return;
    await api.sync.stopPeerDiscovery();
  },

  pairWithPeer: async (addr, pin) => {
    if (!isTauri()) return false;
    set({ pairingBusy: true, inlineFeedback: null });
    try {
      const response = await api.sync.pairWithPeer(addr, pin);
      if (response.success && response.data) {
        set({
          status: response.data,
          hasStickyIssue: false,
          modalStep: 'overview',
          inlineFeedback: response.data.peer
            ? {
                text: t('sync.toast.pairedSuccess', {
                  device: response.data.peer.deviceName,
                }),
                tone: 'success',
              }
            : null,
        });
        void useTaskStore.getState().loadTasks();
        return true;
      }
      const errorText = tAppError(response.error, 'sync.toast.pairFailed');
      set({
        inlineFeedback: {
          text: errorText,
          tone: 'error',
          command: isTimeoutErrorText(response.error)
            ? buildWindowsFirewallCommand(addr)
            : undefined,
        },
      });
      return false;
    } finally {
      set({ pairingBusy: false });
    }
  },

  triggerManualSync: async () => {
    if (!isTauri()) {
      set({ inlineFeedback: { text: t('sync.desktopOnly'), tone: 'neutral' } });
      return false;
    }
    if (get().status.isSyncing) return false;
    set((state) => ({
      inlineFeedback: null,
      status: { ...state.status, isSyncing: true },
    }));
    try {
      const response = await api.sync.triggerManualSync();
      if (response.success && response.data) {
        set({
          status: response.data,
          hasStickyIssue: false,
          inlineFeedback: get().isModalOpen
            ? { text: t('sync.pill.synced'), tone: 'success' }
            : null,
        });
        void useTaskStore.getState().loadTasks();
        get().showCloudPillFeedback(t('sync.pill.synced'), 'success');
        return true;
      }
      const errText = tAppError(response.error, 'sync.toast.syncFailed');
      const pillText = isOfflineErrorText(response.error)
        ? t('sync.pill.offline')
        : t('sync.pill.failed');
      set({
        hasStickyIssue: true,
        inlineFeedback: get().isModalOpen
          ? { text: errText, tone: 'error' }
          : null,
      });
      get().showCloudPillFeedback(pillText, 'error');
      await get().refreshStatus();
      return false;
    } catch {
      set({
        hasStickyIssue: true,
        inlineFeedback: get().isModalOpen
          ? { text: t('sync.toast.syncFailed'), tone: 'error' }
          : null,
      });
      get().showCloudPillFeedback(t('sync.pill.failed'), 'error');
      await get().refreshStatus();
      return false;
    }
  },

  unpairPeer: async (deviceId) => {
    if (!isTauri()) return false;
    set({ busy: true, inlineFeedback: null });
    try {
      const response = await api.sync.unpairPeer(deviceId);
      if (response.success && response.data) {
        set({
          status: response.data,
          hasStickyIssue: false,
          modalStep: 'choose-role',
          inlineFeedback: { text: t('sync.toast.unpaired'), tone: 'neutral' },
        });
        return true;
      }
      set({
        inlineFeedback: {
          text: tAppError(response.error, 'sync.toast.unpairFailed'),
          tone: 'error',
        },
      });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  acknowledgeRemoteTaskUpdate: (taskId) => {
    set((state) => {
      if (!(taskId in state.remoteTaskUpdates)) return state;
      const next = { ...state.remoteTaskUpdates };
      delete next[taskId];
      return { remoteTaskUpdates: next };
    });
  },
}));

export function resetSyncStoreListenersForTests() {
  for (const unlisten of unlisteners) {
    unlisten();
  }
  unlisteners = [];
  listeningStarted = false;
  if (cloudPillTimer) {
    clearTimeout(cloudPillTimer);
    cloudPillTimer = null;
  }
}
