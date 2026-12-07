export type SyncMode = 'auto' | 'manual';

export type SyncConnectionState =
  | 'disabled'
  | 'unpaired'
  | 'listening'
  | 'connecting'
  | 'online'
  | 'offline'
  | 'syncing';

export interface DiscoveredPeer {
  deviceId: string;
  deviceName: string;
  platform: string;
  appVersion: string;
  addr: string;
  port: number;
}

export interface ActivePairingHost {
  pin: string;
  expiresAtMs: number;
  remainingAttempts: number;
  addrs: string[];
}

export interface PairedPeerSummary {
  deviceId: string;
  deviceName: string;
  platform: string;
  lastKnownAddr?: string;
  pairedAt: string;
  lastSyncAt?: string;
}

export interface SyncStatusSnapshot {
  enabled: boolean;
  mode: SyncMode;
  deviceId: string;
  deviceName: string;
  platform: string;
  listenPort: number | null;
  localAddrs: string[];
  peer: PairedPeerSummary | null;
  connectionState: SyncConnectionState;
  lastSyncAt: string | null;
  isSyncing: boolean;
  hasPendingChanges: boolean;
  activePairingHost: ActivePairingHost | null;
  lastError: string | null;
}

export interface SyncNoticeEvent {
  code: string;
  level: 'info' | 'success' | 'warning' | 'error';
  deviceName?: string;
  detail?: string;
  count?: number;
}

export interface SyncTasksMergedEvent {
  updatedTaskIds: string[];
  deletedTaskIds: string[];
  skippedLargeAttachments: string[];
  manual: boolean;
}
