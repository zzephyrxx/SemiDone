use crate::models::ApiResponse;
use crate::sync::types::{ActivePairingHost, DiscoveredPeer, SyncMode, SyncStatusSnapshot};
use crate::sync::SyncService;
use tauri::State;

#[tauri::command]
pub async fn get_sync_status(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    Ok(ApiResponse::success(sync.get_status()))
}

#[tauri::command]
pub async fn set_sync_enabled(
    enabled: bool,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    match sync.set_enabled(enabled).await {
        Ok(status) => Ok(ApiResponse::success(status)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn set_sync_mode(
    mode: String,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    let Some(parsed) = SyncMode::from_str_opt(&mode) else {
        return Ok(ApiResponse::error("无效的同步模式".to_string()));
    };
    match sync.set_mode(parsed).await {
        Ok(status) => Ok(ApiResponse::success(status)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn set_sync_device_name(
    device_name: String,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    match sync.set_device_name(device_name).await {
        Ok(status) => Ok(ApiResponse::success(status)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn start_pairing_host(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<ActivePairingHost>, String> {
    match sync.start_pairing_host().await {
        Ok(host) => Ok(ApiResponse::success(host)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn cancel_pairing_host(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    Ok(ApiResponse::success(sync.cancel_pairing_host()))
}

#[tauri::command]
pub async fn start_peer_discovery(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<Vec<DiscoveredPeer>>, String> {
    match sync.start_peer_discovery() {
        Ok(peers) => Ok(ApiResponse::success(peers)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn stop_peer_discovery(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<bool>, String> {
    sync.stop_peer_discovery();
    Ok(ApiResponse::success(true))
}

#[tauri::command]
pub async fn list_discovered_peers(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<Vec<DiscoveredPeer>>, String> {
    Ok(ApiResponse::success(sync.list_discovered_peers()))
}

#[tauri::command]
pub async fn pair_with_peer(
    addr: String,
    pin: String,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    match sync.pair_with_peer(addr, pin).await {
        Ok(status) => Ok(ApiResponse::success(status)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn trigger_manual_sync(
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    match sync.trigger_manual_sync().await {
        Ok(status) => Ok(ApiResponse::success(status)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}

#[tauri::command]
pub async fn unpair_peer(
    device_id: String,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<SyncStatusSnapshot>, String> {
    match sync.unpair_peer(device_id).await {
        Ok(status) => Ok(ApiResponse::success(status)),
        Err(err) => Ok(ApiResponse::error(err)),
    }
}
