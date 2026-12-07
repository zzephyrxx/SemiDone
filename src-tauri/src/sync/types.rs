use crate::models::Task;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const SYNC_PROTOCOL_VERSION: u16 = 1;
pub const SYNC_APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const SYNC_CAPABILITIES: &[&str] = &["tasks_v1", "attachments_v1", "shared_mode_v1"];
pub const DEFAULT_SYNC_PORT: u16 = 47821;
pub const MAX_ATTACHMENT_SYNC_BYTES: u64 = 20 * 1024 * 1024; // 20 MB
pub const ATTACHMENT_CHUNK_SIZE: usize = 64 * 1024; // 64 KB
pub const PAIRING_TTL_SECS: u64 = 180; // 3 minutes
pub const PAIRING_MAX_ATTEMPTS: u8 = 3;
pub const TOMBSTONE_TTL_DAYS: i64 = 7;
pub const MDNS_SERVICE_TYPE: &str = "_semidone-sync._tcp.local.";

pub fn current_platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
}

pub fn now_unix_ms() -> u64 {
    Utc::now().timestamp_millis().max(0) as u64
}

pub fn parse_rfc3339_ms(raw: &str) -> Option<u64> {
    chrono::DateTime::parse_from_rfc3339(raw)
        .ok()
        .map(|dt| dt.timestamp_millis().max(0) as u64)
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hlc {
    pub ts: u64,
    pub counter: u32,
    pub device_id: String,
}

impl Hlc {
    pub fn zero() -> Self {
        Self::default()
    }

    pub fn is_zero(&self) -> bool {
        self.ts == 0 && self.counter == 0 && self.device_id.is_empty()
    }

    pub fn from_timestamp(ts_ms: u64, device_id: &str) -> Self {
        Self {
            ts: ts_ms,
            counter: 0,
            device_id: device_id.to_string(),
        }
    }

    pub fn tick(&mut self, wall_ms: u64, device_id: &str) -> Hlc {
        if wall_ms > self.ts {
            self.ts = wall_ms;
            self.counter = 0;
        } else {
            self.counter = self.counter.saturating_add(1);
        }
        self.device_id = device_id.to_string();
        self.clone()
    }

    pub fn receive(&mut self, remote: &Hlc, wall_ms: u64, device_id: &str) -> Hlc {
        let max_ts = self.ts.max(remote.ts).max(wall_ms);
        if max_ts == self.ts && max_ts == remote.ts {
            self.counter = self.counter.max(remote.counter).saturating_add(1);
        } else if max_ts == self.ts {
            self.counter = self.counter.saturating_add(1);
        } else if max_ts == remote.ts {
            self.ts = remote.ts;
            self.counter = remote.counter.saturating_add(1);
        } else {
            self.ts = max_ts;
            self.counter = 0;
        }
        self.device_id = device_id.to_string();
        self.clone()
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SyncMode {
    #[default]
    Auto,
    Manual,
}

impl SyncMode {
    pub fn from_str_opt(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "auto" => Some(Self::Auto),
            "manual" => Some(Self::Manual),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncIdentity {
    pub device_id: String,
    pub device_name: String,
    pub ed25519_private_key: String,
    pub ed25519_public_key: String,
    #[serde(default = "default_sync_port")]
    pub preferred_port: u16,
}

fn default_sync_port() -> u16 {
    DEFAULT_SYNC_PORT
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustedPeer {
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    pub public_key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_known_addr: Option<String>,
    pub paired_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_sync_at: Option<String>,
    #[serde(default)]
    pub last_acked_hlc: Hlc,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtaskClock {
    pub updated: Hlc,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted: Option<Hlc>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskSyncMeta {
    #[serde(default)]
    pub field_clocks: BTreeMap<String, Hlc>,
    #[serde(default)]
    pub subtask_clocks: BTreeMap<String, SubtaskClock>,
    #[serde(default)]
    pub extra_clocks: BTreeMap<String, Hlc>,
}

impl TaskSyncMeta {
    pub fn max_clock(&self) -> Hlc {
        let mut best = Hlc::zero();
        for clock in self.field_clocks.values() {
            if clock > &best {
                best = clock.clone();
            }
        }
        for sub in self.subtask_clocks.values() {
            if sub.updated > best {
                best = sub.updated.clone();
            }
            if let Some(deleted) = &sub.deleted {
                if deleted > &best {
                    best = deleted.clone();
                }
            }
        }
        for clock in self.extra_clocks.values() {
            if clock > &best {
                best = clock.clone();
            }
        }
        best
    }

    pub fn field_clock(&self, field: &str) -> Hlc {
        self.field_clocks.get(field).cloned().unwrap_or_default()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskTombstone {
    pub task_id: String,
    pub deleted_at: String,
    pub clock: Hlc,
    #[serde(default)]
    pub acked_by: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStateDoc {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub mode: SyncMode,
    #[serde(default)]
    pub mode_updated_at: Hlc,
    #[serde(default)]
    pub trusted_peers: Vec<TrustedPeer>,
    #[serde(default)]
    pub hlc: Hlc,
    #[serde(default)]
    pub task_meta: BTreeMap<String, TaskSyncMeta>,
    #[serde(default)]
    pub tombstones: Vec<TaskTombstone>,
    #[serde(default)]
    pub has_pending_changes: bool,
}

fn default_schema_version() -> u32 {
    1
}

impl Default for SyncStateDoc {
    fn default() -> Self {
        Self {
            schema_version: 1,
            enabled: false,
            mode: SyncMode::Auto,
            mode_updated_at: Hlc::zero(),
            trusted_peers: Vec::new(),
            hlc: Hlc::zero(),
            task_meta: BTreeMap::new(),
            tombstones: Vec::new(),
            has_pending_changes: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SyncConnectionState {
    Disabled,
    Unpaired,
    Listening,
    Connecting,
    Online,
    Offline,
    Syncing,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredPeer {
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    pub app_version: String,
    pub addr: String,
    pub port: u16,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivePairingHost {
    pub pin: String,
    pub expires_at_ms: u64,
    pub remaining_attempts: u8,
    pub addrs: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedPeerSummary {
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_known_addr: Option<String>,
    pub paired_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_sync_at: Option<String>,
}

impl From<&TrustedPeer> for PairedPeerSummary {
    fn from(peer: &TrustedPeer) -> Self {
        Self {
            device_id: peer.device_id.clone(),
            device_name: peer.device_name.clone(),
            platform: peer.platform.clone(),
            last_known_addr: peer.last_known_addr.clone(),
            paired_at: peer.paired_at.clone(),
            last_sync_at: peer.last_sync_at.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatusSnapshot {
    pub enabled: bool,
    pub mode: SyncMode,
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    pub listen_port: Option<u16>,
    pub local_addrs: Vec<String>,
    pub peer: Option<PairedPeerSummary>,
    pub connection_state: SyncConnectionState,
    pub last_sync_at: Option<String>,
    pub is_syncing: bool,
    pub has_pending_changes: bool,
    pub active_pairing_host: Option<ActivePairingHost>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncNoticeEvent {
    pub code: String,
    pub level: String, // "info" | "success" | "warning" | "error"
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncTasksMergedEvent {
    pub updated_task_ids: Vec<String>,
    pub deleted_task_ids: Vec<String>,
    pub skipped_large_attachments: Vec<String>,
    pub manual: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WireTaskBundle {
    pub task: Task,
    pub meta: TaskSyncMeta,
    /// Map of normalized attachment relative_path -> sha256 hex digest.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub attachment_hashes: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnapshotPayload {
    pub mode: SyncMode,
    pub mode_updated_at: Hlc,
    pub hlc: Hlc,
    pub device_name: String,
    pub platform: String,
    pub tasks: Vec<WireTaskBundle>,
    pub tombstones: Vec<TaskTombstone>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SyncMessage {
    Ping,
    Pong,
    NotifyChange,
    SyncRequest {
        snapshot: SyncSnapshotPayload,
    },
    SyncResponse {
        snapshot: SyncSnapshotPayload,
        ack_hlc: Hlc,
    },
    SyncAck {
        ack_hlc: Hlc,
    },
    AttachmentRequest {
        task_id: String,
        attachment_id: String,
        relative_path: String,
        expected_sha256: String,
    },
    AttachmentStart {
        relative_path: String,
        size: u64,
        sha256: String,
    },
    AttachmentEnd {
        relative_path: String,
        sha256: String,
    },
    AttachmentError {
        relative_path: String,
        reason: String,
    },
    UnpairNotice {
        device_id: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MissingAttachmentRef {
    pub task_id: String,
    pub attachment_id: String,
    pub relative_path: String,
    pub expected_sha256: String,
    pub size: u64,
    pub name: String,
}
