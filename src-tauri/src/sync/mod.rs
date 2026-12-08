pub mod commands;
pub mod crypto;
pub mod discovery;
pub mod merge;
pub mod transport;
pub mod types;

use crate::models::Task;
use crate::storage::{atomic_write_bytes, Storage};
use crate::sync::crypto::{
    default_device_name, generate_pin, load_or_create_identity, save_identity, sha256_file,
};
use crate::sync::discovery::{format_local_addrs, MdnsRuntime};
use crate::sync::merge::{
    build_snapshot_payload, ensure_local_metadata, gc_tombstones, mark_tombstones_acked,
    merge_remote_snapshot, record_local_task_delete, record_local_task_upsert,
};
use crate::sync::transport::{
    client_auth_handshake, client_pair_handshake, read_raw_frame, server_auth_handshake,
    server_pair_handshake, AuthError, EncryptedStream, PairServerError, FRAME_AUTH_INIT,
    FRAME_PAIR_INIT,
};
use crate::sync::types::{
    current_platform, now_unix_ms, ActivePairingHost, DiscoveredPeer, PairedPeerSummary,
    SyncConnectionState, SyncIdentity, SyncMessage, SyncMode, SyncNoticeEvent, SyncStateDoc,
    SyncStatusSnapshot, SyncTasksMergedEvent, TrustedPeer, DEFAULT_SYNC_PORT, PAIRING_MAX_ATTEMPTS,
    PAIRING_TTL_SECS, SYNC_APP_VERSION,
};
use chrono::Utc;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, mpsc, oneshot, watch};

const SYNC_STATE_FILE: &str = "sync_state.json";
const AUTO_DEBOUNCE_MS: u64 = 500;
const HEARTBEAT_SECS: u64 = 15;
const CONNECT_TIMEOUT_SECS: u64 = 6;
const IO_TIMEOUT_SECS: u64 = 30;

#[derive(Debug, Clone)]
struct PairingHostState {
    pin: String,
    expires_at_ms: u64,
    remaining_attempts: u8,
}

type ActiveSessionSyncTx = mpsc::UnboundedSender<oneshot::Sender<Result<(), String>>>;

struct SyncInner {
    identity: Option<SyncIdentity>,
    state: SyncStateDoc,
    listen_port: Option<u16>,
    connection_state: SyncConnectionState,
    is_syncing: bool,
    active_pairing: Option<PairingHostState>,
    last_error: Option<String>,
    runtime_shutdown: Option<watch::Sender<bool>>,
    mdns: Option<MdnsRuntime>,
    active_session_count: usize,
    active_session_sync_tx: Option<ActiveSessionSyncTx>,
    manual_sync_wakeup: Option<mpsc::UnboundedSender<()>>,
    use_mdns: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LocalChangeKind {
    TaskMutation,
    ModeChanged,
}

pub type SyncEventEmitter = Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>;

#[derive(Clone)]
pub struct SyncService {
    storage: Arc<Mutex<Storage>>,
    event_emitter: Option<SyncEventEmitter>,
    inner: Arc<Mutex<SyncInner>>,
    local_change_tx: broadcast::Sender<LocalChangeKind>,
}

impl SyncService {
    pub fn new(storage: Arc<Mutex<Storage>>, event_emitter: Option<SyncEventEmitter>) -> Self {
        Self::new_with_options(storage, event_emitter, true)
    }

    pub fn new_with_options(
        storage: Arc<Mutex<Storage>>,
        event_emitter: Option<SyncEventEmitter>,
        use_mdns: bool,
    ) -> Self {
        let data_dir = storage
            .lock()
            .map(|s| s.data_dir_pathbuf())
            .unwrap_or_else(|_| PathBuf::from("."));
        let state = load_sync_state(&data_dir).unwrap_or_default();
        let identity = if state.enabled || data_dir.join("sync_identity.json").exists() {
            load_or_create_identity(&data_dir).ok()
        } else {
            None
        };
        let initial_conn = if !state.enabled {
            SyncConnectionState::Disabled
        } else if state.trusted_peers.is_empty() {
            SyncConnectionState::Unpaired
        } else {
            SyncConnectionState::Offline
        };

        let (local_change_tx, _) = broadcast::channel(64);
        Self {
            storage,
            event_emitter,
            inner: Arc::new(Mutex::new(SyncInner {
                identity,
                state,
                listen_port: None,
                connection_state: initial_conn,
                is_syncing: false,
                active_pairing: None,
                last_error: None,
                runtime_shutdown: None,
                mdns: None,
                active_session_count: 0,
                active_session_sync_tx: None,
                manual_sync_wakeup: None,
                use_mdns,
            })),
            local_change_tx,
        }
    }

    /// Start background runtime only if sync was persisted as enabled.
    pub async fn start_if_enabled(&self) {
        let enabled = self
            .inner
            .lock()
            .map(|g| g.state.enabled)
            .unwrap_or(false);
        if enabled {
            if let Err(err) = self.start_runtime().await {
                log::warn!("[Sync] Failed to auto-start LAN sync runtime: {err}");
                if let Ok(mut g) = self.inner.lock() {
                    g.last_error = Some(err);
                    g.connection_state = SyncConnectionState::Offline;
                }
                self.emit_status();
            }
        }
    }

    fn data_dir(&self) -> PathBuf {
        self.storage
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .data_dir_pathbuf()
    }

    fn ensure_identity(&self) -> Result<SyncIdentity, String> {
        let dir = self.data_dir();
        let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
        if let Some(id) = guard.identity.clone() {
            return Ok(id);
        }
        let id = load_or_create_identity(&dir)?;
        guard.identity = Some(id.clone());
        Ok(id)
    }

    fn persist_state_locked(&self, state: &SyncStateDoc) -> Result<(), String> {
        let dir = self.data_dir();
        save_sync_state(&dir, state)
    }

    pub fn get_status(&self) -> SyncStatusSnapshot {
        let now = now_unix_ms();
        let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());

        // Expire stale pairing host automatically on read
        if let Some(host) = &guard.active_pairing {
            if now >= host.expires_at_ms || host.remaining_attempts == 0 {
                guard.active_pairing = None;
            }
        }

        let listen_port = guard.listen_port;
        let local_addrs = listen_port.map(format_local_addrs).unwrap_or_default();
        let device_id = guard
            .identity
            .as_ref()
            .map(|i| i.device_id.clone())
            .unwrap_or_default();
        let device_name = guard
            .identity
            .as_ref()
            .map(|i| i.device_name.clone())
            .unwrap_or_else(default_device_name);
        let peer = guard.state.trusted_peers.first().map(PairedPeerSummary::from);
        let last_sync_at = peer.as_ref().and_then(|p| p.last_sync_at.clone());
        let active_pairing_host = guard.active_pairing.as_ref().map(|h| ActivePairingHost {
            pin: h.pin.clone(),
            expires_at_ms: h.expires_at_ms,
            remaining_attempts: h.remaining_attempts,
            addrs: local_addrs.clone(),
        });

        SyncStatusSnapshot {
            enabled: guard.state.enabled,
            mode: guard.state.mode,
            device_id,
            device_name,
            platform: current_platform().to_string(),
            listen_port,
            local_addrs,
            peer,
            connection_state: guard.connection_state,
            last_sync_at,
            is_syncing: guard.is_syncing,
            has_pending_changes: guard.state.enabled && !guard.state.trusted_peers.is_empty() && guard.state.has_pending_changes,
            active_pairing_host,
            last_error: guard.last_error.clone(),
        }
    }

    fn emit_event<T: serde::Serialize>(&self, event: &str, payload: T) {
        if let Some(emitter) = &self.event_emitter {
            if let Ok(value) = serde_json::to_value(payload) {
                emitter(event, value);
            }
        }
    }

    fn emit_status(&self) {
        if self.event_emitter.is_some() {
            let status = self.get_status();
            self.emit_event("sync://state-changed", status);
        }
    }

    fn emit_discovered(&self, peers: Vec<DiscoveredPeer>) {
        self.emit_event("sync://discovered-peers", peers);
    }

    fn emit_tasks_merged(&self, event: SyncTasksMergedEvent) {
        self.emit_event("sync://tasks-merged", event);
    }

    fn emit_notice(&self, notice: SyncNoticeEvent) {
        self.emit_event("sync://notice", notice);
    }

    pub async fn set_enabled(&self, enabled: bool) -> Result<SyncStatusSnapshot, String> {
        if enabled {
            let identity = self.ensure_identity()?;
            let tasks = self
                .storage
                .lock()
                .map_err(|e| e.to_string())?
                .load_tasks()
                .map_err(|e| e.to_string())?;
            {
                let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
                guard.state.enabled = true;
                guard.last_error = None;
                ensure_local_metadata(&tasks, &mut guard.state, &identity.device_id);
                self.persist_state_locked(&guard.state)?;
            }
            self.start_runtime().await?;
        } else {
            self.stop_runtime();
            {
                let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
                guard.state.enabled = false;
                guard.active_pairing = None;
                guard.connection_state = SyncConnectionState::Disabled;
                guard.is_syncing = false;
                guard.last_error = None;
                self.persist_state_locked(&guard.state)?;
            }
        }
        let status = self.get_status();
        self.emit_status();
        Ok(status)
    }

    pub async fn set_mode(&self, mode: SyncMode) -> Result<SyncStatusSnapshot, String> {
        let identity = self.ensure_identity()?;
        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.state.mode = mode;
            guard.state.mode_updated_at = guard
                .state
                .hlc
                .tick(now_unix_ms(), &identity.device_id);
            if !guard.state.trusted_peers.is_empty() {
                guard.state.has_pending_changes = true;
            }
            self.persist_state_locked(&guard.state)?;
        }
        let _ = self.local_change_tx.send(LocalChangeKind::ModeChanged);

        // If switching from Manual to Auto while enabled & paired, wake auto-connector.
        if mode == SyncMode::Auto {
            let wakeup = self
                .inner
                .lock()
                .ok()
                .and_then(|g| g.manual_sync_wakeup.clone());
            if let Some(tx) = wakeup {
                let _ = tx.send(());
            }
        }

        let status = self.get_status();
        self.emit_status();
        Ok(status)
    }

    pub async fn set_device_name(&self, name: String) -> Result<SyncStatusSnapshot, String> {
        let trimmed = name.trim().to_string();
        if trimmed.is_empty() {
            return Err("设备名称不能为空".to_string());
        }
        let clipped: String = trimmed.chars().take(40).collect();
        let mut identity = self.ensure_identity()?;
        identity.device_name = clipped.clone();
        save_identity(&self.data_dir(), &identity)?;

        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.identity = Some(identity.clone());
            if let (Some(mdns), Some(port)) = (guard.mdns.as_ref(), guard.listen_port) {
                let _ = mdns.register(
                    &identity.device_id,
                    &identity.device_name,
                    current_platform(),
                    SYNC_APP_VERSION,
                    port,
                );
            }
        }
        let _ = self.local_change_tx.send(LocalChangeKind::TaskMutation);
        let status = self.get_status();
        self.emit_status();
        Ok(status)
    }

    pub async fn start_pairing_host(&self) -> Result<ActivePairingHost, String> {
        let enabled = self.inner.lock().map_err(|e| e.to_string())?.state.enabled;
        if !enabled {
            return Err("请先开启同步开关".to_string());
        }
        if self.inner.lock().map_err(|e| e.to_string())?.listen_port.is_none() {
            self.start_runtime().await?;
        }
        let pin = generate_pin();
        let expires_at_ms = now_unix_ms() + PAIRING_TTL_SECS * 1000;
        let addrs = {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.active_pairing = Some(PairingHostState {
                pin: pin.clone(),
                expires_at_ms,
                remaining_attempts: PAIRING_MAX_ATTEMPTS,
            });
            guard.last_error = None;
            guard.listen_port.map(format_local_addrs).unwrap_or_default()
        };
        self.emit_status();

        // Schedule automatic expiration notice/cleanup
        let service = self.clone();
        let expected_pin = pin.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(PAIRING_TTL_SECS + 1)).await;
            let expired = {
                let mut guard = service.inner.lock().unwrap_or_else(|e| e.into_inner());
                if guard
                    .active_pairing
                    .as_ref()
                    .is_some_and(|p| p.pin == expected_pin)
                {
                    guard.active_pairing = None;
                    true
                } else {
                    false
                }
            };
            if expired {
                service.emit_status();
            }
        });

        Ok(ActivePairingHost {
            pin,
            expires_at_ms,
            remaining_attempts: PAIRING_MAX_ATTEMPTS,
            addrs,
        })
    }

    pub fn cancel_pairing_host(&self) -> SyncStatusSnapshot {
        if let Ok(mut guard) = self.inner.lock() {
            guard.active_pairing = None;
        }
        let status = self.get_status();
        self.emit_status();
        status
    }

    pub fn start_peer_discovery(&self) -> Result<Vec<DiscoveredPeer>, String> {
        let identity = self.ensure_identity()?;
        let service = self.clone();
        let guard = self.inner.lock().map_err(|e| e.to_string())?;
        if let Some(mdns) = guard.mdns.as_ref() {
            mdns.start_browsing(identity.device_id, move |peers| {
                service.emit_discovered(peers);
            })?;
            Ok(mdns.discovered_peers())
        } else {
            Ok(Vec::new())
        }
    }

    pub fn stop_peer_discovery(&self) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(mdns) = guard.mdns.as_ref() {
                mdns.stop_browsing();
            }
        }
    }

    pub fn list_discovered_peers(&self) -> Vec<DiscoveredPeer> {
        self.inner
            .lock()
            .ok()
            .and_then(|g| g.mdns.as_ref().map(|m| m.discovered_peers()))
            .unwrap_or_default()
    }

    /// Initiator pairs with a remote host using its IP:port and 4-digit PIN, then immediately runs initial bidirectional merge.
    pub async fn pair_with_peer(
        &self,
        raw_addr: String,
        pin: String,
    ) -> Result<SyncStatusSnapshot, String> {
        let pin = pin.trim().to_string();
        if pin.len() != 4 || !pin.chars().all(|c| c.is_ascii_digit()) {
            return Err("请输入 4 位数字配对码".to_string());
        }
        let addr = normalize_addr_input(&raw_addr)?;

        let enabled = self.inner.lock().map_err(|e| e.to_string())?.state.enabled;
        if !enabled {
            return Err("请先开启同步开关".to_string());
        }
        if self.inner.lock().map_err(|e| e.to_string())?.listen_port.is_none() {
            self.start_runtime().await?;
        }

        let identity = self.ensure_identity()?;
        let local_port = self
            .inner
            .lock()
            .map_err(|e| e.to_string())?
            .listen_port
            .unwrap_or(DEFAULT_SYNC_PORT);

        let stream = tokio::time::timeout(
            Duration::from_secs(CONNECT_TIMEOUT_SECS),
            TcpStream::connect(&addr),
        )
        .await
        .map_err(|_| {
            "连接超时：请确认对方已开启同步且在同一局域网；若对方为 Windows，请允许防火墙放行或改由 Windows 端发起连接".to_string()
        })?
        .map_err(|e| format!("无法连接到设备 ({}): {}", addr, e))?;

        let peer_ip = stream
            .peer_addr()
            .map(|a| a.ip().to_string())
            .unwrap_or_else(|_| addr.split(':').next().unwrap_or("127.0.0.1").to_string());

        let (peer, mut enc_stream) =
            client_pair_handshake(stream, &identity, local_port, &peer_ip, &pin).await?;

        let peer_id = peer.device_id.clone();
        let peer_name = peer.device_name.clone();

        // Phase 1 UI is 1-to-1 while keeping underlying Vec<TrustedPeer> for future multi-device expansion.
        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.state.trusted_peers.clear();
            guard.state.trusted_peers.push(peer);
            guard.active_pairing = None;
            guard.last_error = None;
            guard.connection_state = SyncConnectionState::Syncing;
            guard.is_syncing = true;
            self.persist_state_locked(&guard.state)?;
        }
        self.emit_status();

        // Perform initial lossless bidirectional sync immediately over the paired channel!
        let sync_res = self
            .perform_initiator_sync(&mut enc_stream, &peer_id, false)
            .await;

        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.is_syncing = false;
            match &sync_res {
                Ok(_) => {
                    guard.connection_state = SyncConnectionState::Online;
                    guard.last_error = None;
                }
                Err(err) => {
                    guard.connection_state = SyncConnectionState::Offline;
                    guard.last_error = Some(err.clone());
                }
            }
        }

        self.emit_notice(SyncNoticeEvent {
            code: "paired_success".into(),
            level: "success".into(),
            device_name: Some(peer_name),
            detail: None,
            count: None,
        });
        let status = self.get_status();
        self.emit_status();

        // Keep an ultra-light standby encrypted channel open in both Auto and Manual modes
        // so manual sync triggered from either side works even across one-way firewalls.
        if sync_res.is_ok() {
            let service = self.clone();
            let shutdown_rx = self
                .inner
                .lock()
                .ok()
                .and_then(|g| g.runtime_shutdown.as_ref().map(|tx| tx.subscribe()));
            if let Some(shutdown_rx) = shutdown_rx {
                tokio::spawn(async move {
                    service
                        .run_initiator_session_loop(enc_stream, peer_id, shutdown_rx)
                        .await;
                });
            }
        }

        sync_res?;
        Ok(status)
    }

    pub async fn trigger_manual_sync(&self) -> Result<SyncStatusSnapshot, String> {
        let (enabled, peer) = {
            let guard = self.inner.lock().map_err(|e| e.to_string())?;
            (guard.state.enabled, guard.state.trusted_peers.first().cloned())
        };
        if !enabled {
            return Err("同步尚未开启".to_string());
        }
        let Some(peer) = peer else {
            return Err("尚未配对设备".to_string());
        };

        // 1. Prefer reusing an already-established encrypted session (inbound OR outbound)
        // so manual sync works bidirectionally even across a one-way firewall (e.g. Win -> Mac).
        let active_tx = self
            .inner
            .lock()
            .ok()
            .and_then(|g| g.active_session_sync_tx.clone());
        if let Some(tx) = active_tx {
            let (reply_tx, reply_rx) = oneshot::channel();
            if tx.send(reply_tx).is_ok() {
                match tokio::time::timeout(Duration::from_secs(12), reply_rx).await {
                    Ok(Ok(Ok(()))) => {
                        let status = self.get_status();
                        self.emit_status();
                        return Ok(status);
                    }
                    Ok(Ok(Err(err))) => {
                        log::warn!("[Sync] Active session manual sync failed, falling back to dial: {err}");
                    }
                    _ => {
                        log::warn!("[Sync] Active session manual sync timed out, falling back to dial");
                    }
                }
            }
        }

        // 2. Fallback: open a clean short-lived outbound connection to the peer.
        let addr = self.resolve_peer_addr(&peer).ok_or_else(|| {
            "对方设备当前离线或未在局域网内发现".to_string()
        })?;
        let identity = self.ensure_identity()?;

        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.is_syncing = true;
            guard.connection_state = SyncConnectionState::Syncing;
            guard.last_error = None;
        }
        self.emit_status();

        let result = self
            .run_one_shot_sync(&addr, &identity, &peer, true)
            .await;

        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.is_syncing = false;
            match &result {
                Ok(_) => {
                    guard.connection_state = if guard.active_session_count > 0 {
                        SyncConnectionState::Online
                    } else if guard.state.mode == SyncMode::Manual {
                        SyncConnectionState::Listening
                    } else {
                        SyncConnectionState::Online
                    };
                    guard.last_error = None;
                }
                Err(err) => {
                    guard.connection_state = if guard.active_session_count > 0 {
                        SyncConnectionState::Online
                    } else {
                        SyncConnectionState::Offline
                    };
                    guard.last_error = Some(err.clone());
                }
            }
        }
        let status = self.get_status();
        self.emit_status();

        result?;
        Ok(status)
    }

    pub async fn unpair_peer(&self, device_id: String) -> Result<SyncStatusSnapshot, String> {
        let (peer_opt, identity_opt) = {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            let removed = guard
                .state
                .trusted_peers
                .iter()
                .find(|p| p.device_id == device_id)
                .cloned();
            guard
                .state
                .trusted_peers
                .retain(|p| p.device_id != device_id);
            if guard.state.trusted_peers.is_empty() && guard.state.enabled {
                guard.connection_state = SyncConnectionState::Unpaired;
                guard.state.has_pending_changes = false;
            }
            guard.is_syncing = false;
            guard.last_error = None;
            self.persist_state_locked(&guard.state)?;
            (removed, guard.identity.clone())
        };

        // Best-effort notify peer if currently reachable on LAN (never blocks unpair).
        if let (Some(peer), Some(identity)) = (peer_opt, identity_opt) {
            if let Some(addr) = self.resolve_peer_addr(&peer) {
                tokio::spawn(async move {
                    if let Ok(Ok(stream)) = tokio::time::timeout(
                        Duration::from_secs(2),
                        TcpStream::connect(&addr),
                    )
                    .await
                    {
                        if let Ok((mut enc, _)) =
                            client_auth_handshake(stream, &identity, &peer).await
                        {
                            let _ = enc
                                .send_message(&SyncMessage::UnpairNotice {
                                    device_id: identity.device_id.clone(),
                                })
                                .await;
                        }
                    }
                });
            }
        }

        let status = self.get_status();
        self.emit_status();
        Ok(status)
    }

    // ==================== Local Mutation Hooks (called by Tauri commands) ====================

    pub fn notify_local_task_created(&self, task: &Task) {
        let (should_push, status_changed) = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if !guard.state.enabled {
                return;
            }
            let Some(dev_id) = guard.identity.as_ref().map(|i| i.device_id.clone()) else {
                return;
            };
            record_local_task_upsert(None, task, &mut guard.state, &dev_id);
            let has_peer = !guard.state.trusted_peers.is_empty();
            let was_pending = guard.state.has_pending_changes;
            if has_peer {
                guard.state.has_pending_changes = true;
            }
            let _ = self.persist_state_locked(&guard.state);
            (
                guard.state.mode == SyncMode::Auto && has_peer,
                has_peer && !was_pending,
            )
        };
        if status_changed {
            self.emit_status();
        }
        if should_push {
            let _ = self.local_change_tx.send(LocalChangeKind::TaskMutation);
        }
    }

    pub fn notify_local_task_updated(&self, old: Option<&Task>, new: &Task) {
        let (should_push, status_changed) = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if !guard.state.enabled {
                return;
            }
            let Some(dev_id) = guard.identity.as_ref().map(|i| i.device_id.clone()) else {
                return;
            };
            record_local_task_upsert(old, new, &mut guard.state, &dev_id);
            let has_peer = !guard.state.trusted_peers.is_empty();
            let was_pending = guard.state.has_pending_changes;
            if has_peer {
                guard.state.has_pending_changes = true;
            }
            let _ = self.persist_state_locked(&guard.state);
            (
                guard.state.mode == SyncMode::Auto && has_peer,
                has_peer && !was_pending,
            )
        };
        if status_changed {
            self.emit_status();
        }
        if should_push {
            let _ = self.local_change_tx.send(LocalChangeKind::TaskMutation);
        }
    }

    pub fn notify_local_task_deleted(&self, task_id: &str) {
        let (should_push, status_changed) = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if !guard.state.enabled {
                return;
            }
            let Some(dev_id) = guard.identity.as_ref().map(|i| i.device_id.clone()) else {
                return;
            };
            record_local_task_delete(task_id, &mut guard.state, &dev_id);
            let has_peer = !guard.state.trusted_peers.is_empty();
            let was_pending = guard.state.has_pending_changes;
            if has_peer {
                guard.state.has_pending_changes = true;
            }
            let _ = self.persist_state_locked(&guard.state);
            (
                guard.state.mode == SyncMode::Auto && has_peer,
                has_peer && !was_pending,
            )
        };
        if status_changed {
            self.emit_status();
        }
        if should_push {
            let _ = self.local_change_tx.send(LocalChangeKind::TaskMutation);
        }
    }

    pub fn notify_local_tasks_bulk_replaced(&self, old_tasks: &[Task], new_tasks: &[Task]) {
        let (should_push, status_changed) = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if !guard.state.enabled {
                return;
            }
            let Some(dev_id) = guard.identity.as_ref().map(|i| i.device_id.clone()) else {
                return;
            };
            let old_map: std::collections::BTreeMap<&str, &Task> =
                old_tasks.iter().map(|t| (t.id.as_str(), t)).collect();
            let new_ids: std::collections::BTreeSet<&str> =
                new_tasks.iter().map(|t| t.id.as_str()).collect();

            for task in new_tasks {
                let prev = old_map.get(task.id.as_str()).copied();
                if prev != Some(task) {
                    record_local_task_upsert(prev, task, &mut guard.state, &dev_id);
                }
            }
            for old in old_tasks {
                if !new_ids.contains(old.id.as_str()) {
                    record_local_task_delete(&old.id, &mut guard.state, &dev_id);
                }
            }
            let has_peer = !guard.state.trusted_peers.is_empty();
            let was_pending = guard.state.has_pending_changes;
            if has_peer {
                guard.state.has_pending_changes = true;
            }
            let _ = self.persist_state_locked(&guard.state);
            (
                guard.state.mode == SyncMode::Auto && has_peer,
                has_peer && !was_pending,
            )
        };
        if status_changed {
            self.emit_status();
        }
        if should_push {
            let _ = self.local_change_tx.send(LocalChangeKind::TaskMutation);
        }
    }

    // ==================== Runtime Management ====================

    async fn start_runtime(&self) -> Result<(), String> {
        self.stop_runtime();

        let identity = self.ensure_identity()?;
        let preferred_port = identity.preferred_port;

        // Bind preferred port first, fall back to OS-assigned ephemeral port if occupied.
        let listener = match TcpListener::bind(("0.0.0.0", preferred_port)).await {
            Ok(l) => l,
            Err(_) => TcpListener::bind(("0.0.0.0", 0))
                .await
                .map_err(|e| format!("无法绑定局域网同步端口: {e}"))?,
        };
        let actual_port = listener
            .local_addr()
            .map_err(|e| format!("获取监听端口失败: {e}"))?
            .port();

        let (shutdown_tx, shutdown_rx) = watch::channel(false);
        let (wakeup_tx, wakeup_rx) = mpsc::unbounded_channel();

        let use_mdns = self.inner.lock().map_err(|e| e.to_string())?.use_mdns;
        let mdns = if use_mdns {
            match MdnsRuntime::start(
                &identity.device_id,
                &identity.device_name,
                current_platform(),
                SYNC_APP_VERSION,
                actual_port,
            ) {
                Ok(m) => Some(m),
                Err(err) => {
                    log::warn!("[Sync] mDNS unavailable (manual IP still works): {err}");
                    None
                }
            }
        } else {
            None
        };

        {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            guard.listen_port = Some(actual_port);
            guard.runtime_shutdown = Some(shutdown_tx);
            guard.mdns = mdns;
            guard.manual_sync_wakeup = Some(wakeup_tx);
            guard.connection_state = if guard.state.trusted_peers.is_empty() {
                SyncConnectionState::Unpaired
            } else if guard.state.mode == SyncMode::Manual {
                SyncConnectionState::Listening
            } else {
                SyncConnectionState::Connecting
            };
        }

        // Spawn TCP accept loop
        let service_accept = self.clone();
        let mut accept_shutdown = shutdown_rx.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = accept_shutdown.changed() => {
                        if *accept_shutdown.borrow() {
                            break;
                        }
                    }
                    accepted = listener.accept() => {
                        match accepted {
                            Ok((stream, peer_sock)) => {
                                let svc = service_accept.clone();
                                let sd = accept_shutdown.clone();
                                tokio::spawn(async move {
                                    svc.handle_incoming_connection(stream, peer_sock.ip().to_string(), sd).await;
                                });
                            }
                            Err(err) => {
                                log::warn!("[Sync] TCP accept error: {err}");
                                tokio::time::sleep(Duration::from_millis(200)).await;
                            }
                        }
                    }
                }
            }
        });

        // Spawn Auto-mode connector/reconnect supervisor
        let service_auto = self.clone();
        tokio::spawn(async move {
            service_auto
                .run_auto_connector_loop(shutdown_rx, wakeup_rx)
                .await;
        });

        self.emit_status();
        Ok(())
    }

    fn stop_runtime(&self) {
        let (shutdown_tx, mdns) = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            guard.listen_port = None;
            guard.active_session_count = 0;
            guard.active_session_sync_tx = None;
            guard.manual_sync_wakeup = None;
            (guard.runtime_shutdown.take(), guard.mdns.take())
        };
        if let Some(tx) = shutdown_tx {
            let _ = tx.send(true);
        }
        if let Some(m) = mdns {
            m.shutdown();
        }
    }

    fn resolve_peer_addr(&self, peer: &TrustedPeer) -> Option<String> {
        if let Ok(guard) = self.inner.lock() {
            if let Some(mdns) = guard.mdns.as_ref() {
                if let Some(live) = mdns.lookup_peer_addr(&peer.device_id) {
                    return Some(live);
                }
            }
        }
        peer.last_known_addr.clone()
    }

    // ==================== Incoming Connection Handler ====================

    async fn handle_incoming_connection(
        &self,
        mut stream: TcpStream,
        peer_ip: String,
        shutdown_rx: watch::Receiver<bool>,
    ) {
        let Ok((frame_type, payload)) =
            tokio::time::timeout(Duration::from_secs(10), read_raw_frame(&mut stream))
                .await
                .unwrap_or(Err("timeout".into()))
        else {
            return;
        };

        match frame_type {
            FRAME_PAIR_INIT => {
                self.handle_incoming_pairing(stream, &payload, &peer_ip, shutdown_rx)
                    .await;
            }
            FRAME_AUTH_INIT => {
                self.handle_incoming_auth_session(stream, &payload, &peer_ip, shutdown_rx)
                    .await;
            }
            _ => {}
        }
    }

    async fn handle_incoming_pairing(
        &self,
        stream: TcpStream,
        init_bytes: &[u8],
        peer_ip: &str,
        shutdown_rx: watch::Receiver<bool>,
    ) {
        let Ok(identity) = self.ensure_identity() else {
            return;
        };
        let (active_pin, local_port) = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            let now = now_unix_ms();
            if let Some(host) = &guard.active_pairing {
                if now >= host.expires_at_ms || host.remaining_attempts == 0 {
                    guard.active_pairing = None;
                }
            }
            (
                guard.active_pairing.as_ref().map(|h| h.pin.clone()),
                guard.listen_port.unwrap_or(DEFAULT_SYNC_PORT),
            )
        };

        match server_pair_handshake(
            stream,
            init_bytes,
            &identity,
            local_port,
            peer_ip,
            active_pin.as_deref(),
        )
        .await
        {
            Ok((peer, mut enc_stream)) => {
                let peer_id = peer.device_id.clone();
                let peer_name = peer.device_name.clone();
                {
                    let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                    guard.state.trusted_peers.clear();
                    guard.state.trusted_peers.push(peer);
                    // One-time PIN destroyed immediately on success
                    guard.active_pairing = None;
                    guard.last_error = None;
                    guard.active_session_count += 1;
                    guard.connection_state = SyncConnectionState::Syncing;
                    guard.is_syncing = true;
                    let _ = self.persist_state_locked(&guard.state);
                }
                self.emit_notice(SyncNoticeEvent {
                    code: "paired_success".into(),
                    level: "success".into(),
                    device_name: Some(peer_name),
                    detail: None,
                    count: None,
                });
                self.emit_status();

                // Responder handles initial sync + stays in lightweight standby (Auto or Manual).
                self.run_responder_session_loop(&mut enc_stream, &peer_id, shutdown_rx)
                    .await;

                {
                    let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                    guard.active_session_count = guard.active_session_count.saturating_sub(1);
                    guard.is_syncing = false;
                    if guard.active_session_count == 0 && guard.state.enabled {
                        guard.connection_state = if guard.state.trusted_peers.is_empty() {
                            SyncConnectionState::Unpaired
                        } else {
                            SyncConnectionState::Offline
                        };
                    }
                }
                self.emit_status();
            }
            Err(PairServerError::WrongPin) => {
                let locked = {
                    let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                    if let Some(host) = guard.active_pairing.as_mut() {
                        host.remaining_attempts = host.remaining_attempts.saturating_sub(1);
                        if host.remaining_attempts == 0 {
                            guard.active_pairing = None;
                            true
                        } else {
                            false
                        }
                    } else {
                        false
                    }
                };
                if locked {
                    self.emit_notice(SyncNoticeEvent {
                        code: "pairing_locked".into(),
                        level: "warning".into(),
                        device_name: None,
                        detail: None,
                        count: None,
                    });
                }
                self.emit_status();
            }
            Err(PairServerError::VersionIncompatible {
                peer_app_version, ..
            }) => {
                self.emit_notice(SyncNoticeEvent {
                    code: "version_incompatible".into(),
                    level: "error".into(),
                    device_name: None,
                    detail: Some(peer_app_version),
                    count: None,
                });
            }
            Err(_) => {}
        }
    }

    async fn handle_incoming_auth_session(
        &self,
        stream: TcpStream,
        init_bytes: &[u8],
        peer_ip: &str,
        shutdown_rx: watch::Receiver<bool>,
    ) {
        let Ok(identity) = self.ensure_identity() else {
            return;
        };
        let trusted_peers = self
            .inner
            .lock()
            .map(|g| g.state.trusted_peers.clone())
            .unwrap_or_default();

        match server_auth_handshake(stream, init_bytes, &identity, &trusted_peers).await {
            Ok((mut enc_stream, peer, _negotiated)) => {
                // Refresh peer's last known IP if we know its port
                {
                    let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                    if let Some(stored) = guard
                        .state
                        .trusted_peers
                        .iter_mut()
                        .find(|p| p.device_id == peer.device_id)
                    {
                        if let Some(old_port) = stored
                            .last_known_addr
                            .as_deref()
                            .and_then(|a| a.rsplit(':').next())
                        {
                            stored.last_known_addr = Some(format!("{}:{}", peer_ip, old_port));
                        }
                    }
                    guard.active_session_count += 1;
                    guard.connection_state = SyncConnectionState::Online;
                    guard.last_error = None;
                }
                self.emit_status();

                self.run_responder_session_loop(&mut enc_stream, &peer.device_id, shutdown_rx)
                    .await;

                {
                    let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                    guard.active_session_count = guard.active_session_count.saturating_sub(1);
                    guard.is_syncing = false;
                    if guard.active_session_count == 0 && guard.state.enabled {
                        guard.connection_state = if guard.state.trusted_peers.is_empty() {
                            SyncConnectionState::Unpaired
                        } else if guard.state.mode == SyncMode::Manual {
                            SyncConnectionState::Listening
                        } else {
                            SyncConnectionState::Offline
                        };
                    }
                }
                self.emit_status();
            }
            Err(AuthError::VersionIncompatible {
                peer_app_version, ..
            }) => {
                self.emit_notice(SyncNoticeEvent {
                    code: "version_incompatible".into(),
                    level: "error".into(),
                    device_name: None,
                    detail: Some(peer_app_version),
                    count: None,
                });
            }
            Err(_) => {}
        }
    }

    // ==================== Session Loops (Collision-Free Protocol) ====================

    async fn run_responder_session_loop(
        &self,
        stream: &mut EncryptedStream,
        peer_id: &str,
        mut shutdown_rx: watch::Receiver<bool>,
    ) {
        let (sess_sync_tx, mut sess_sync_rx) = mpsc::unbounded_channel();
        {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            guard.active_session_sync_tx = Some(sess_sync_tx);
        }

        let mut local_rx = self.local_change_tx.subscribe();
        let mut debounce_pending = false;
        let mut pending_manual_replies: Vec<oneshot::Sender<Result<(), String>>> = Vec::new();
        let debounce_sleep = tokio::time::sleep(Duration::from_secs(3600));
        tokio::pin!(debounce_sleep);

        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                }
                Some(reply_tx) = sess_sync_rx.recv() => {
                    debounce_pending = false;
                    if stream.send_message(&SyncMessage::NotifyChange).await.is_err() {
                        let _ = reply_tx.send(Err("与对方设备的连接已断开".to_string()));
                        break;
                    }
                    pending_manual_replies.push(reply_tx);
                }
                Ok(kind) = local_rx.recv() => {
                    match kind {
                        LocalChangeKind::ModeChanged => {
                            debounce_pending = false;
                            if stream.send_message(&SyncMessage::NotifyChange).await.is_err() {
                                break;
                            }
                        }
                        LocalChangeKind::TaskMutation => {
                            let is_auto = self.inner.lock().map(|g| g.state.mode == SyncMode::Auto).unwrap_or(false);
                            if is_auto {
                                debounce_pending = true;
                                debounce_sleep.as_mut().reset(tokio::time::Instant::now() + Duration::from_millis(AUTO_DEBOUNCE_MS));
                            }
                        }
                    }
                }
                _ = &mut debounce_sleep, if debounce_pending => {
                    debounce_pending = false;
                    if stream.send_message(&SyncMessage::NotifyChange).await.is_err() {
                        break;
                    }
                }
                msg_res = tokio::time::timeout(Duration::from_secs(HEARTBEAT_SECS * 3), stream.recv_message()) => {
                    let Ok(Ok(msg)) = msg_res else {
                        break;
                    };
                    match msg {
                        SyncMessage::Ping => {
                            if stream.send_message(&SyncMessage::Pong).await.is_err() {
                                break;
                            }
                        }
                        SyncMessage::Pong | SyncMessage::NotifyChange => {}
                        SyncMessage::SyncRequest { snapshot } => {
                            {
                                let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                                g.is_syncing = true;
                                g.connection_state = SyncConnectionState::Syncing;
                            }
                            self.emit_status();

                            let res = self.handle_responder_sync(stream, peer_id, snapshot).await;

                            for reply_tx in pending_manual_replies.drain(..) {
                                let _ = reply_tx.send(res.clone());
                            }

                            {
                                let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                                g.is_syncing = false;
                                if res.is_ok() {
                                    g.connection_state = SyncConnectionState::Online;
                                }
                            }
                            self.emit_status();

                            if res.is_err() {
                                break;
                            }
                        }
                        SyncMessage::UnpairNotice { device_id } => {
                            self.handle_remote_unpair(&device_id);
                            break;
                        }
                        _ => {}
                    }
                }
            }
        }

        for reply_tx in pending_manual_replies.drain(..) {
            let _ = reply_tx.send(Err("与对方设备的连接已断开".to_string()));
        }
        if let Ok(mut guard) = self.inner.lock() {
            if guard.active_session_count <= 1 {
                guard.active_session_sync_tx = None;
            }
        }
    }

    async fn run_initiator_session_loop(
        &self,
        mut stream: EncryptedStream,
        peer_id: String,
        mut shutdown_rx: watch::Receiver<bool>,
    ) {
        let (sess_sync_tx, mut sess_sync_rx) = mpsc::unbounded_channel();
        {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            guard.active_session_count += 1;
            guard.active_session_sync_tx = Some(sess_sync_tx);
            guard.connection_state = SyncConnectionState::Online;
        }
        self.emit_status();

        let mut local_rx = self.local_change_tx.subscribe();
        let mut heartbeat = tokio::time::interval(Duration::from_secs(HEARTBEAT_SECS));
        heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut debounce_pending = false;
        let debounce_sleep = tokio::time::sleep(Duration::from_secs(3600));
        tokio::pin!(debounce_sleep);

        loop {
            let still_paired = {
                let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                g.state.enabled
                    && g.state.trusted_peers.iter().any(|p| p.device_id == peer_id)
            };
            if !still_paired {
                break;
            }

            tokio::select! {
                _ = shutdown_rx.changed() => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                }
                Some(reply_tx) = sess_sync_rx.recv() => {
                    debounce_pending = false;
                    let res = self.run_sync_step_on_session(&mut stream, &peer_id, true).await;
                    let ok = res.is_ok();
                    let _ = reply_tx.send(res);
                    if !ok {
                        break;
                    }
                }
                _ = heartbeat.tick() => {
                    if stream.send_message(&SyncMessage::Ping).await.is_err() {
                        break;
                    }
                }
                Ok(kind) = local_rx.recv() => {
                    match kind {
                        LocalChangeKind::ModeChanged => {
                            debounce_pending = false;
                            if self.run_sync_step_on_session(&mut stream, &peer_id, false).await.is_err() {
                                break;
                            }
                        }
                        LocalChangeKind::TaskMutation => {
                            let is_auto = self.inner.lock().map(|g| g.state.mode == SyncMode::Auto).unwrap_or(false);
                            if is_auto {
                                debounce_pending = true;
                                debounce_sleep.as_mut().reset(tokio::time::Instant::now() + Duration::from_millis(AUTO_DEBOUNCE_MS));
                            }
                        }
                    }
                }
                _ = &mut debounce_sleep, if debounce_pending => {
                    debounce_pending = false;
                    if self.run_sync_step_on_session(&mut stream, &peer_id, false).await.is_err() {
                        break;
                    }
                }
                msg_res = stream.recv_message() => {
                    match msg_res {
                        Ok(SyncMessage::Ping) => {
                            if stream.send_message(&SyncMessage::Pong).await.is_err() {
                                break;
                            }
                        }
                        Ok(SyncMessage::Pong) => {}
                        Ok(SyncMessage::NotifyChange) => {
                            if self.run_sync_step_on_session(&mut stream, &peer_id, false).await.is_err() {
                                break;
                            }
                        }
                        Ok(SyncMessage::UnpairNotice { device_id }) => {
                            self.handle_remote_unpair(&device_id);
                            break;
                        }
                        Ok(_) => {}
                        Err(_) => break,
                    }
                }
            }
        }

        {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            guard.active_session_count = guard.active_session_count.saturating_sub(1);
            if guard.active_session_count == 0 {
                guard.active_session_sync_tx = None;
            }
            guard.is_syncing = false;
            if guard.active_session_count == 0 && guard.state.enabled {
                guard.connection_state = if guard.state.trusted_peers.is_empty() {
                    SyncConnectionState::Unpaired
                } else if guard.state.mode == SyncMode::Manual {
                    SyncConnectionState::Listening
                } else {
                    SyncConnectionState::Offline
                };
            }
        }
        self.emit_status();
    }

    async fn run_sync_step_on_session(
        &self,
        stream: &mut EncryptedStream,
        peer_id: &str,
        manual: bool,
    ) -> Result<(), String> {
        {
            let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            g.is_syncing = true;
            g.connection_state = SyncConnectionState::Syncing;
        }
        self.emit_status();

        let res = self.perform_initiator_sync(stream, peer_id, manual).await;

        {
            let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            g.is_syncing = false;
            if res.is_ok() {
                g.connection_state = SyncConnectionState::Online;
            }
        }
        self.emit_status();
        res
    }

    async fn run_auto_connector_loop(
        &self,
        mut shutdown_rx: watch::Receiver<bool>,
        mut wakeup_rx: mpsc::UnboundedReceiver<()>,
    ) {
        let mut backoff_secs = 2u64;
        loop {
            if *shutdown_rx.borrow() {
                break;
            }
            let maybe_target = {
                let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                if g.state.enabled && g.active_session_count == 0 {
                    g.state
                        .trusted_peers
                        .first()
                        .cloned()
                        .map(|p| (p, g.identity.clone(), g.state.mode))
                } else {
                    None
                }
            };

            if let Some((peer, Some(identity), mode)) = maybe_target {
                // To avoid both sides dialing simultaneously, the device with smaller device_id
                // dials aggressively (2s..30s), while the larger device_id dials on a slightly staggered cadence.
                let stagger = if identity.device_id > peer.device_id { 3 } else { 0 };
                if let Some(addr) = self.resolve_peer_addr(&peer) {
                    if let Ok(Ok(stream)) = tokio::time::timeout(
                        Duration::from_secs(CONNECT_TIMEOUT_SECS),
                        TcpStream::connect(&addr),
                    )
                    .await
                    {
                        match client_auth_handshake(stream, &identity, &peer).await {
                            Ok((mut enc_stream, _)) => {
                                backoff_secs = 2;
                                // In Auto mode, sync immediately upon connecting.
                                // In Manual mode, enter silent standby without syncing until the user clicks Sync Now.
                                let initial_ok = if mode == SyncMode::Auto {
                                    self.run_sync_step_on_session(
                                        &mut enc_stream,
                                        &peer.device_id,
                                        false,
                                    )
                                    .await
                                    .is_ok()
                                } else {
                                    true
                                };
                                if initial_ok {
                                    self.run_initiator_session_loop(
                                        enc_stream,
                                        peer.device_id.clone(),
                                        shutdown_rx.clone(),
                                    )
                                    .await;
                                    continue;
                                }
                            }
                            Err(AuthError::PeerUnpaired) => {
                                self.handle_remote_unpair(&peer.device_id);
                                continue;
                            }
                            Err(AuthError::VersionIncompatible {
                                peer_app_version, ..
                            }) => {
                                self.emit_notice(SyncNoticeEvent {
                                    code: "version_incompatible".into(),
                                    level: "error".into(),
                                    device_name: Some(peer.device_name.clone()),
                                    detail: Some(peer_app_version),
                                    count: None,
                                });
                                backoff_secs = 30;
                            }
                            Err(_) => {}
                        }
                    }
                }
                let wait = Duration::from_secs((backoff_secs + stagger).min(30));
                backoff_secs = (backoff_secs * 2).min(30);
                tokio::select! {
                    _ = shutdown_rx.changed() => if *shutdown_rx.borrow() { break; },
                    _ = wakeup_rx.recv() => { backoff_secs = 2; }
                    _ = tokio::time::sleep(wait) => {}
                }
            } else {
                backoff_secs = 2;
                tokio::select! {
                    _ = shutdown_rx.changed() => if *shutdown_rx.borrow() { break; },
                    _ = wakeup_rx.recv() => {}
                    _ = tokio::time::sleep(Duration::from_secs(5)) => {}
                }
            }
        }
    }

    async fn run_one_shot_sync(
        &self,
        addr: &str,
        identity: &SyncIdentity,
        peer: &TrustedPeer,
        manual: bool,
    ) -> Result<(), String> {
        let stream = tokio::time::timeout(
            Duration::from_secs(CONNECT_TIMEOUT_SECS),
            TcpStream::connect(addr),
        )
        .await
        .map_err(|_| "连接对方超时，请确认对方已在线".to_string())?
        .map_err(|_| "对方设备当前离线或不可达".to_string())?;

        let (mut enc_stream, _) = match client_auth_handshake(stream, identity, peer).await {
            Ok(v) => v,
            Err(AuthError::PeerUnpaired) => {
                self.handle_remote_unpair(&peer.device_id);
                return Err("对方已解除配对".to_string());
            }
            Err(AuthError::VersionIncompatible {
                peer_app_version, ..
            }) => {
                self.emit_notice(SyncNoticeEvent {
                    code: "version_incompatible".into(),
                    level: "error".into(),
                    device_name: Some(peer.device_name.clone()),
                    detail: Some(peer_app_version.clone()),
                    count: None,
                });
                return Err(format!("协议版本不兼容（对方 v{}）", peer_app_version));
            }
            Err(err) => return Err(err.to_string()),
        };

        self.perform_initiator_sync(&mut enc_stream, &peer.device_id, manual)
            .await
    }

    fn handle_remote_unpair(&self, peer_device_id: &str) {
        let peer_name = {
            let mut guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            let name = guard
                .state
                .trusted_peers
                .iter()
                .find(|p| p.device_id == peer_device_id)
                .map(|p| p.device_name.clone());
            guard
                .state
                .trusted_peers
                .retain(|p| p.device_id != peer_device_id);
            if guard.state.trusted_peers.is_empty() && guard.state.enabled {
                guard.connection_state = SyncConnectionState::Unpaired;
                guard.state.has_pending_changes = false;
            }
            guard.is_syncing = false;
            let _ = self.persist_state_locked(&guard.state);
            name
        };
        if peer_name.is_some() {
            self.emit_notice(SyncNoticeEvent {
                code: "peer_unpaired".into(),
                level: "warning".into(),
                device_name: peer_name,
                detail: None,
                count: None,
            });
            self.emit_status();
        }
    }

    // ==================== Core Bidirectional Sync Exchange ====================

    fn build_local_snapshot(&self) -> Result<crate::sync::types::SyncSnapshotPayload, String> {
        let identity = self.ensure_identity()?;
        let (tasks, attachments_dir) = {
            let st = self.storage.lock().map_err(|e| e.to_string())?;
            let tasks = st.load_tasks().map_err(|e| e.to_string())?;
            (tasks, st.get_attachments_dir())
        };
        let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
        let snap = build_snapshot_payload(
            &tasks,
            &mut guard.state,
            &identity.device_id,
            &identity.device_name,
            current_platform(),
            |rel| hash_attachment_in_dir(&attachments_dir, rel),
        );
        self.persist_state_locked(&guard.state)?;
        Ok(snap)
    }

    fn apply_remote_snapshot(
        &self,
        peer_id: &str,
        remote: &crate::sync::types::SyncSnapshotPayload,
    ) -> Result<merge::MergeOutcome, String> {
        let identity = self.ensure_identity()?;
        let (local_tasks, attachments_dir) = {
            let st = self.storage.lock().map_err(|e| e.to_string())?;
            let tasks = st.load_tasks().map_err(|e| e.to_string())?;
            (tasks, st.get_attachments_dir())
        };

        let outcome = {
            let mut guard = self.inner.lock().map_err(|e| e.to_string())?;
            // Update peer's latest device name/platform if changed
            if let Some(peer) = guard
                .state
                .trusted_peers
                .iter_mut()
                .find(|p| p.device_id == peer_id)
            {
                if !remote.device_name.trim().is_empty() {
                    peer.device_name = remote.device_name.clone();
                }
                if !remote.platform.trim().is_empty() {
                    peer.platform = remote.platform.clone();
                }
            }
            let out = merge_remote_snapshot(
                &local_tasks,
                &mut guard.state,
                remote,
                peer_id,
                &identity.device_id,
                |rel| hash_attachment_in_dir(&attachments_dir, rel),
            );
            self.persist_state_locked(&guard.state)?;
            out
        };

        if outcome.local_tasks_changed {
            let st = self.storage.lock().map_err(|e| e.to_string())?;
            st.save_tasks(&outcome.merged_tasks)
                .map_err(|e| e.to_string())?;
            for deleted_id in &outcome.deleted_task_ids {
                let _ = st.delete_task_attachments(deleted_id);
            }
        }
        Ok(outcome)
    }

    fn mark_sync_completed(&self, peer_id: &str, peer_hlc: &types::Hlc, synced_local_hlc: &types::Hlc) {
        if let Ok(mut guard) = self.inner.lock() {
            let now_str = Utc::now().to_rfc3339();
            if let Some(peer) = guard
                .state
                .trusted_peers
                .iter_mut()
                .find(|p| p.device_id == peer_id)
            {
                peer.last_sync_at = Some(now_str);
                if peer_hlc > &peer.last_acked_hlc {
                    peer.last_acked_hlc = peer_hlc.clone();
                }
            }
            if &guard.state.hlc <= synced_local_hlc {
                guard.state.has_pending_changes = false;
            }
            mark_tombstones_acked(&mut guard.state, peer_id, Utc::now());
            gc_tombstones(&mut guard.state, Utc::now());
            let _ = self.persist_state_locked(&guard.state);
        }
    }

    async fn perform_initiator_sync(
        &self,
        stream: &mut EncryptedStream,
        peer_id: &str,
        manual: bool,
    ) -> Result<(), String> {
        let local_snap = self.build_local_snapshot()?;
        let sent_local_hlc = local_snap.hlc.clone();
        stream
            .send_message(&SyncMessage::SyncRequest {
                snapshot: local_snap,
            })
            .await?;

        // Wait for SyncResponse (skipping benign in-flight Ping/Pong/NotifyChange)
        let (remote_snap, _ack_hlc) = loop {
            let msg = tokio::time::timeout(
                Duration::from_secs(IO_TIMEOUT_SECS),
                stream.recv_message(),
            )
            .await
            .map_err(|_| "等待同步响应超时".to_string())??;
            match msg {
                SyncMessage::SyncResponse { snapshot, ack_hlc } => break (snapshot, ack_hlc),
                SyncMessage::Ping => {
                    stream.send_message(&SyncMessage::Pong).await?;
                }
                SyncMessage::Pong | SyncMessage::NotifyChange => continue,
                SyncMessage::UnpairNotice { device_id } => {
                    self.handle_remote_unpair(&device_id);
                    return Err("对方已解除配对".to_string());
                }
                other => return Err(format!("收到意外的同步响应: {:?}", other)),
            }
        };

        let remote_hlc = remote_snap.hlc.clone();
        let outcome = self.apply_remote_snapshot(peer_id, &remote_snap)?;

        // Phase 1: Initiator pulls its missing attachments from Responder
        self.pull_missing_attachments(stream, &outcome.missing_attachments)
            .await?;

        let my_hlc = self
            .inner
            .lock()
            .map(|g| g.state.hlc.clone())
            .unwrap_or_default();
        let synced_hlc = if my_hlc > sent_local_hlc { my_hlc.clone() } else { sent_local_hlc };
        stream.send_message(&SyncMessage::SyncAck { ack_hlc: my_hlc }).await?;

        // Phase 2: Serve any attachment requests from Responder until Responder sends SyncAck
        loop {
            let msg = tokio::time::timeout(
                Duration::from_secs(IO_TIMEOUT_SECS),
                stream.recv_message(),
            )
            .await
            .map_err(|_| "等待同步确认超时".to_string())??;
            match msg {
                SyncMessage::AttachmentRequest {
                    relative_path,
                    expected_sha256,
                    ..
                } => {
                    self.serve_attachment_request(stream, &relative_path, &expected_sha256)
                        .await?;
                }
                SyncMessage::SyncAck { .. } => break,
                SyncMessage::Ping => {
                    stream.send_message(&SyncMessage::Pong).await?;
                }
                SyncMessage::Pong | SyncMessage::NotifyChange => continue,
                _ => break,
            }
        }

        self.mark_sync_completed(peer_id, &remote_hlc, &synced_hlc);
        self.emit_post_merge_events(&outcome, manual);
        Ok(())
    }

    async fn handle_responder_sync(
        &self,
        stream: &mut EncryptedStream,
        peer_id: &str,
        remote_snap: crate::sync::types::SyncSnapshotPayload,
    ) -> Result<(), String> {
        let remote_hlc = remote_snap.hlc.clone();
        let outcome = self.apply_remote_snapshot(peer_id, &remote_snap)?;
        let merged_snap = self.build_local_snapshot()?;
        let my_hlc = merged_snap.hlc.clone();

        stream
            .send_message(&SyncMessage::SyncResponse {
                snapshot: merged_snap,
                ack_hlc: remote_hlc.clone(),
            })
            .await?;

        // Phase 1: Serve initiator's attachment requests until initiator sends SyncAck
        loop {
            let msg = tokio::time::timeout(
                Duration::from_secs(IO_TIMEOUT_SECS),
                stream.recv_message(),
            )
            .await
            .map_err(|_| "等待附件同步超时".to_string())??;
            match msg {
                SyncMessage::AttachmentRequest {
                    relative_path,
                    expected_sha256,
                    ..
                } => {
                    self.serve_attachment_request(stream, &relative_path, &expected_sha256)
                        .await?;
                }
                SyncMessage::SyncAck { .. } => break,
                SyncMessage::Ping => {
                    stream.send_message(&SyncMessage::Pong).await?;
                }
                SyncMessage::Pong | SyncMessage::NotifyChange => continue,
                _ => break,
            }
        }

        // Phase 2: Pull responder's missing attachments from initiator, then send SyncAck
        self.pull_missing_attachments(stream, &outcome.missing_attachments)
            .await?;
        stream
            .send_message(&SyncMessage::SyncAck { ack_hlc: my_hlc.clone() })
            .await?;

        self.mark_sync_completed(peer_id, &remote_hlc, &my_hlc);
        self.emit_post_merge_events(&outcome, false);
        Ok(())
    }

    async fn pull_missing_attachments(
        &self,
        stream: &mut EncryptedStream,
        missing: &[types::MissingAttachmentRef],
    ) -> Result<(), String> {
        for att in missing {
            let target_path = {
                let st = self.storage.lock().map_err(|e| e.to_string())?;
                st.ensure_attachments_dir().map_err(|e| e.to_string())?;
                st.resolve_attachment_path(&att.relative_path)
                    .map_err(|e| e.to_string())?
            };
            stream
                .send_message(&SyncMessage::AttachmentRequest {
                    task_id: att.task_id.clone(),
                    attachment_id: att.attachment_id.clone(),
                    relative_path: att.relative_path.clone(),
                    expected_sha256: att.expected_sha256.clone(),
                })
                .await?;
            let _ = stream
                .recv_attachment_to_path(&target_path, &att.expected_sha256)
                .await?;
        }
        Ok(())
    }

    async fn serve_attachment_request(
        &self,
        stream: &mut EncryptedStream,
        relative_path: &str,
        expected_sha256: &str,
    ) -> Result<(), String> {
        let full_path = {
            let st = self.storage.lock().map_err(|e| e.to_string())?;
            st.resolve_attachment_path(relative_path)
                .map_err(|e| e.to_string())?
        };
        stream
            .send_attachment_file(relative_path, &full_path, expected_sha256)
            .await
    }

    fn emit_post_merge_events(&self, outcome: &merge::MergeOutcome, manual: bool) {
        if !outcome.skipped_large_attachments.is_empty() {
            self.emit_notice(SyncNoticeEvent {
                code: "attachments_skipped_too_large".into(),
                level: "warning".into(),
                device_name: None,
                detail: Some(outcome.skipped_large_attachments.join(", ")),
                count: Some(outcome.skipped_large_attachments.len()),
            });
        }
        if outcome.local_tasks_changed || !outcome.missing_attachments.is_empty() {
            self.emit_tasks_merged(SyncTasksMergedEvent {
                updated_task_ids: outcome.updated_task_ids.clone(),
                deleted_task_ids: outcome.deleted_task_ids.clone(),
                skipped_large_attachments: outcome.skipped_large_attachments.clone(),
                manual,
            });
        }
    }
}

fn normalize_addr_input(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("请输入设备地址".to_string());
    }
    if trimmed.contains(':') {
        Ok(trimmed.to_string())
    } else {
        Ok(format!("{}:{}", trimmed, DEFAULT_SYNC_PORT))
    }
}

fn hash_attachment_in_dir(attachments_dir: &Path, relative_path: &str) -> Option<String> {
    let normalized = relative_path.replace('\\', "/");
    let parts: Vec<&str> = normalized.split('/').collect();
    if parts.len() != 2
        || parts.iter().any(|p| p.is_empty() || *p == "." || *p == ".." || p.contains('\\'))
    {
        return None;
    }
    let full_path = attachments_dir.join(parts[0]).join(parts[1]);
    if !full_path.exists() {
        return None;
    }
    sha256_file(&full_path).ok()
}

fn load_sync_state(data_dir: &Path) -> Result<SyncStateDoc, String> {
    let path = data_dir.join(SYNC_STATE_FILE);
    if !path.exists() {
        return Ok(SyncStateDoc::default());
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取同步状态失败: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("解析同步状态失败: {e}"))
}

fn save_sync_state(data_dir: &Path, state: &SyncStateDoc) -> Result<(), String> {
    let path = data_dir.join(SYNC_STATE_FILE);
    let json =
        serde_json::to_string_pretty(state).map_err(|e| format!("序列化同步状态失败: {e}"))?;
    atomic_write_bytes(&path, json.as_bytes()).map_err(|e| format!("保存同步状态失败: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{Attachment, Priority, UpdateTaskRequest};
    use base64::{engine::general_purpose, Engine as _};
    use std::collections::BTreeMap;

    fn make_temp_service() -> (PathBuf, Arc<Mutex<Storage>>, SyncService) {
        let dir = std::env::temp_dir().join(format!("semidone-sync-it-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let storage = Arc::new(Mutex::new(Storage::new_in_container(dir.clone()).unwrap()));
        // Disable mDNS in unit tests so loopback twin-node tests are fast & deterministic
        let svc = SyncService::new_with_options(Arc::clone(&storage), None, false);
        (dir, storage, svc)
    }

    #[tokio::test]
    async fn twin_node_end_to_end_pairing_lockout_merge_attachments_auto_manual_and_unpair() {
        let (dir_a, storage_a, svc_a) = make_temp_service();
        let (dir_b, storage_b, svc_b) = make_temp_service();

        // Disabled by default -> zero port bound
        assert!(!svc_a.get_status().enabled);
        assert!(svc_a.get_status().listen_port.is_none());

        // Seed initial tasks on both devices + an attachment on A
        let task_a = {
            let st = storage_a.lock().unwrap();
            let mut t = Task::new("Task From A".into(), Some("Desc A".into()), Some(Priority::High), None, None, None, false, None);
            let rel = st
                .save_attachment(
                    &t.id,
                    "att1",
                    "hello.txt",
                    &general_purpose::STANDARD.encode(b"Hello LAN Attachment!"),
                )
                .unwrap();
            t.attachments = Some(vec![Attachment {
                id: "att1".into(),
                name: "hello.txt".into(),
                size: 21,
                file_type: "text/plain".into(),
                data: None,
                path: Some(rel),
                created_at: Utc::now().to_rfc3339(),
                extra: BTreeMap::new(),
            }]);
            st.add_task(t).unwrap()
        };
        let task_b = {
            let st = storage_b.lock().unwrap();
            let t = Task::new("Task From B".into(), None, Some(Priority::Low), None, None, None, false, None);
            st.add_task(t).unwrap()
        };

        // Enable both nodes
        svc_a.set_enabled(true).await.unwrap();
        svc_b.set_enabled(true).await.unwrap();
        let port_b = svc_b.get_status().listen_port.expect("B listening");

        // B opens pairing host
        let host_info = svc_b.start_pairing_host().await.unwrap();
        let wrong_pin = if host_info.pin == "0000" { "1111" } else { "0000" };

        // 3 wrong PIN attempts lock out and invalidate the PIN
        for _ in 0..3 {
            let err = svc_a
                .pair_with_peer(format!("127.0.0.1:{}", port_b), wrong_pin.into())
                .await;
            assert!(err.is_err());
        }
        assert!(svc_b.get_status().active_pairing_host.is_none());

        // Regenerate PIN and pair successfully
        let host_info2 = svc_b.start_pairing_host().await.unwrap();
        svc_a
            .pair_with_peer(format!("127.0.0.1:{}", port_b), host_info2.pin.clone())
            .await
            .expect("pairing should succeed");

        // PIN destroyed immediately after pairing
        assert!(svc_b.get_status().active_pairing_host.is_none());

        // Wait briefly for responder to finish writing merged state
        tokio::time::sleep(Duration::from_millis(200)).await;

        // Both devices now have both tasks AND B received A's attachment file!
        let tasks_on_a = storage_a.lock().unwrap().load_tasks().unwrap();
        let tasks_on_b = storage_b.lock().unwrap().load_tasks().unwrap();
        assert_eq!(tasks_on_a.len(), 2);
        assert_eq!(tasks_on_b.len(), 2);
        let att_path_b = storage_b
            .lock()
            .unwrap()
            .resolve_attachment_path(
                task_a.attachments.as_ref().unwrap()[0].path.as_deref().unwrap(),
            )
            .unwrap();
        assert_eq!(
            std::fs::read(&att_path_b).unwrap(),
            b"Hello LAN Attachment!"
        );

        // Auto mode push: update task_a on A -> arrives on B after 500ms debounce
        let updated = {
            let st = storage_a.lock().unwrap();
            let req = UpdateTaskRequest {
                title: Some("Task From A (Auto Synced)".into()),
                description: None,
                completed: None,
                is_pinned: Some(true),
                priority: None,
                due_date: None,
                clear_due_date: false,
                attachments: None,
                subtasks: None,
                recurrence: None,
                clear_recurrence: false,
                is_recurrence_child: None,
                parent_task_id: None,
                recurrence_child_created: None,
            };
            st.update_task(&task_a.id, &req).unwrap().unwrap()
        };
        svc_a.notify_local_task_updated(Some(&task_a), &updated);
        tokio::time::sleep(Duration::from_millis(900)).await;

        let tasks_on_b_after_auto = storage_b.lock().unwrap().load_tasks().unwrap();
        let synced_a = tasks_on_b_after_auto
            .iter()
            .find(|t| t.id == task_a.id)
            .unwrap();
        assert_eq!(synced_a.title, "Task From A (Auto Synced)");
        assert!(synced_a.is_pinned);

        // Switch to Manual mode on B -> propagates to A (shared mode)
        svc_b.set_mode(SyncMode::Manual).await.unwrap();
        tokio::time::sleep(Duration::from_millis(900)).await;
        assert_eq!(svc_a.get_status().mode, SyncMode::Manual);

        // Edit task_b on A in Manual mode -> should NOT auto-push to B
        let old_b_on_a = tasks_on_a.iter().find(|t| t.id == task_b.id).cloned();
        let edited_b = {
            let st = storage_a.lock().unwrap();
            let req = UpdateTaskRequest {
                title: Some("Manual Synced B".into()),
                description: None,
                completed: None,
                is_pinned: None,
                priority: None,
                due_date: None,
                clear_due_date: false,
                attachments: None,
                subtasks: None,
                recurrence: None,
                clear_recurrence: false,
                is_recurrence_child: None,
                parent_task_id: None,
                recurrence_child_created: None,
            };
            st.update_task(&task_b.id, &req).unwrap().unwrap()
        };
        svc_a.notify_local_task_updated(old_b_on_a.as_ref(), &edited_b);
        assert!(svc_a.get_status().has_pending_changes);
        tokio::time::sleep(Duration::from_millis(800)).await;
        let b_before_manual = storage_b.lock().unwrap().load_tasks().unwrap();
        assert_eq!(
            b_before_manual.iter().find(|t| t.id == task_b.id).unwrap().title,
            "Task From B"
        );

        // Trigger manual sync on A -> pushes to B via short-lived connection
        svc_a.trigger_manual_sync().await.expect("manual sync ok");
        assert!(!svc_a.get_status().has_pending_changes);
        let b_after_manual = storage_b.lock().unwrap().load_tasks().unwrap();
        assert_eq!(
            b_after_manual.iter().find(|t| t.id == task_b.id).unwrap().title,
            "Manual Synced B"
        );

        // Unpair on A -> local tasks remain intact on both A and B!
        let peer_id_b = svc_a.get_status().peer.unwrap().device_id;
        svc_a.unpair_peer(peer_id_b).await.unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert!(svc_a.get_status().peer.is_none());
        assert_eq!(storage_a.lock().unwrap().load_tasks().unwrap().len(), 2);
        assert_eq!(storage_b.lock().unwrap().load_tasks().unwrap().len(), 2);

        // Disable both nodes cleanly
        svc_a.set_enabled(false).await.unwrap();
        svc_b.set_enabled(false).await.unwrap();
        assert!(svc_a.get_status().listen_port.is_none());

        let _ = std::fs::remove_dir_all(dir_a);
        let _ = std::fs::remove_dir_all(dir_b);
    }

    #[tokio::test]
    async fn responder_manual_sync_reuses_active_inbound_session_when_peer_inbound_port_is_blocked() {
        let (dir_win, storage_win, svc_win) = make_temp_service();
        let (dir_mac, storage_mac, svc_mac) = make_temp_service();

        svc_win.set_enabled(true).await.unwrap();
        svc_mac.set_enabled(true).await.unwrap();
        let port_mac = svc_mac.get_status().listen_port.unwrap();

        // Win pairs to Mac (Win initiates TCP connection to Mac; Mac is responder)
        let host = svc_mac.start_pairing_host().await.unwrap();
        svc_win
            .pair_with_peer(format!("127.0.0.1:{}", port_mac), host.pin)
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;

        // Simulate Windows Firewall dropping all Mac -> Win inbound packets by pointing
        // Mac's stored address for Win to an unreachable blackhole port.
        {
            let mut g = svc_mac.inner.lock().unwrap();
            g.state.trusted_peers[0].last_known_addr = Some("127.0.0.1:1".into());
        }

        // Switch to Manual mode while Win's inbound port is blocked -> standby channel stays alive!
        svc_mac.set_mode(SyncMode::Manual).await.unwrap();
        tokio::time::sleep(Duration::from_millis(250)).await;
        assert_eq!(svc_win.get_status().mode, SyncMode::Manual);

        // Create a task on Mac in Manual mode -> must NOT auto-push to Win
        let mac_task = {
            let st = storage_mac.lock().unwrap();
            let t = Task::new("Created on Mac in Manual mode behind Win firewall".into(), None, Some(Priority::High), None, None, None, false, None);
            st.add_task(t).unwrap()
        };
        svc_mac.notify_local_task_created(&mac_task);
        assert!(svc_mac.get_status().has_pending_changes);
        tokio::time::sleep(Duration::from_millis(750)).await;
        assert!(
            !storage_win
                .lock()
                .unwrap()
                .load_tasks()
                .unwrap()
                .iter()
                .any(|t| t.id == mac_task.id),
            "Manual mode must not auto-push local edits"
        );

        // Clicking "Sync Now" on Mac succeeds via the standby inbound session even in Manual mode!
        svc_mac
            .trigger_manual_sync()
            .await
            .expect("Mac manual sync should succeed via standby inbound session in Manual mode");
        assert!(!svc_mac.get_status().has_pending_changes);

        let win_tasks = storage_win.lock().unwrap().load_tasks().unwrap();
        assert!(win_tasks.iter().any(|t| t.id == mac_task.id));

        svc_win.set_enabled(false).await.unwrap();
        svc_mac.set_enabled(false).await.unwrap();
        let _ = std::fs::remove_dir_all(dir_win);
        let _ = std::fs::remove_dir_all(dir_mac);
    }

    #[tokio::test]
    async fn emits_status_events_through_abstract_emitter() {
        let dir = std::env::temp_dir().join(format!("semidone-sync-emit-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let storage = Arc::new(Mutex::new(Storage::new_in_container(dir.clone()).unwrap()));
        let events: Arc<Mutex<Vec<(String, serde_json::Value)>>> = Arc::new(Mutex::new(Vec::new()));
        let captured = Arc::clone(&events);
        let emitter: SyncEventEmitter = Arc::new(move |event, payload| {
            captured.lock().unwrap().push((event.to_string(), payload));
        });
        let svc = SyncService::new_with_options(storage, Some(emitter), false);

        svc.set_enabled(true).await.unwrap();
        svc.set_enabled(false).await.unwrap();

        let emitted = events.lock().unwrap();
        assert!(emitted.iter().any(|(name, payload)| {
            name == "sync://state-changed" && payload["enabled"] == serde_json::Value::Bool(true)
        }));
        assert!(emitted.iter().any(|(name, payload)| {
            name == "sync://state-changed" && payload["enabled"] == serde_json::Value::Bool(false)
        }));

        let _ = std::fs::remove_dir_all(dir);
    }
}
