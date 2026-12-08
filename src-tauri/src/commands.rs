use crate::models::*;
use crate::storage::Storage;
use crate::sync::SyncService;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};
use tauri_plugin_notification::NotificationExt;

type StorageState<'a> = State<'a, Arc<Mutex<Storage>>>;

#[tauri::command]
pub fn notify_pomodoro(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|error| error.to_string())
}

/// App Store Zen is rendered by AppKit because macOS WKWebView paints an
/// opaque backing. All task mutations continue through the existing stores.
#[tauri::command]
pub async fn set_native_zen_panel(window: tauri::WebviewWindow, payload: Option<String>) -> Result<(), String> {
    #[cfg(all(target_os = "macos", feature = "app-store"))]
    {
        if let Some(ref json) = payload {
            let _: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
        }
        let encoded = payload.map(std::ffi::CString::new).transpose().map_err(|e| e.to_string())?;
        let (sender, receiver) = std::sync::mpsc::channel();
        window.with_webview(move |webview| {
            unsafe extern "C" { fn semidone_set_zen_panel(webview: *mut std::ffi::c_void, json: *const std::ffi::c_char) -> bool; }
            let ok = unsafe { semidone_set_zen_panel(webview.inner(), encoded.as_ref().map_or(std::ptr::null(), |s| s.as_ptr())) };
            let _ = sender.send(ok);
        }).map_err(|e| e.to_string())?;
        return if receiver.recv_timeout(std::time::Duration::from_secs(2)).map_err(|e| e.to_string())? { Ok(()) } else { Err("原生 Zen 面板不可用".into()) };
    }
    #[cfg(not(all(target_os = "macos", feature = "app-store")))]
    { let _ = (window, payload); Ok(()) }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum WindowExpansionPhase {
    Prepare,
    Reveal,
    Reset,
    Collapse,
    LogoReveal,
}

impl WindowExpansionPhase {
    fn parse(phase: &str) -> Result<Self, String> {
        match phase {
            "prepare" => Ok(Self::Prepare),
            "reveal" => Ok(Self::Reveal),
            "reset" => Ok(Self::Reset),
            "collapse" => Ok(Self::Collapse),
            "logo-reveal" => Ok(Self::LogoReveal),
            _ => Err("无效的窗口展开阶段".into()),
        }
    }

    #[cfg(any(all(target_os = "macos", feature = "app-store"), test))]
    fn as_ffi_code(self) -> u32 {
        match self {
            Self::Prepare => 0,
            Self::Reveal => 1,
            Self::Reset => 2,
            Self::Collapse => 3,
            Self::LogoReveal => 4,
        }
    }
}

fn clamp_expansion_duration_ms(duration_ms: u32) -> f64 {
    duration_ms.min(400) as f64
}

#[cfg(any(all(target_os = "macos", not(feature = "app-store")), test))]
#[derive(Default)]
struct DesktopWindowAlphaGuard {
    saved_alpha: std::collections::HashMap<usize, f64>,
}

#[cfg(any(all(target_os = "macos", not(feature = "app-store")), test))]
impl DesktopWindowAlphaGuard {
    /// Returns the target `NSWindow.alphaValue` to apply, if any.
    fn apply(
        &mut self,
        window_key: usize,
        phase: WindowExpansionPhase,
        current_alpha: f64,
    ) -> Option<f64> {
        match phase {
            WindowExpansionPhase::Prepare => {
                self.saved_alpha.entry(window_key).or_insert_with(|| {
                    if current_alpha.is_finite() && current_alpha > 0.0 {
                        current_alpha.min(1.0)
                    } else {
                        1.0
                    }
                });
                Some(0.0)
            }
            WindowExpansionPhase::Reveal
            | WindowExpansionPhase::LogoReveal
            | WindowExpansionPhase::Reset => self.saved_alpha.remove(&window_key),
            WindowExpansionPhase::Collapse => None,
        }
    }
}

#[cfg(all(target_os = "macos", not(feature = "app-store")))]
fn desktop_alpha_guard() -> &'static Mutex<DesktopWindowAlphaGuard> {
    static GUARD: std::sync::OnceLock<Mutex<DesktopWindowAlphaGuard>> = std::sync::OnceLock::new();
    GUARD.get_or_init(|| Mutex::new(DesktopWindowAlphaGuard::default()))
}

#[tauri::command]
pub async fn set_window_expansion_phase(
    window: tauri::WebviewWindow,
    phase: String,
    duration_ms: u32,
) -> Result<(), String> {
    let parsed = WindowExpansionPhase::parse(&phase)?;
    let clamped_duration_ms = clamp_expansion_duration_ms(duration_ms);
    #[cfg(all(target_os = "macos", feature = "app-store"))]
    {
        unsafe extern "C" {
            fn semidone_window_expansion(
                window: *mut std::ffi::c_void,
                phase: u32,
                duration_ms: f64,
            );
        }
        let action = parsed.as_ffi_code();
        let (send, receive) = std::sync::mpsc::channel();
        let target = window.clone();
        window
            .run_on_main_thread(move || {
                let result = target
                    .ns_window()
                    .map_err(|error| error.to_string())
                    .map(|pointer| {
                        unsafe {
                            semidone_window_expansion(
                                pointer.cast(),
                                action,
                                clamped_duration_ms,
                            )
                        };
                    });
                let _ = send.send(result);
            })
            .map_err(|error| error.to_string())?;
        receive
            .recv_timeout(std::time::Duration::from_secs(2))
            .map_err(|error| error.to_string())?
    }
    #[cfg(all(target_os = "macos", not(feature = "app-store")))]
    {
        let _ = clamped_duration_ms;
        let (send, receive) = std::sync::mpsc::channel();
        let target = window.clone();
        window
            .run_on_main_thread(move || {
                let result = target
                    .ns_window()
                    .map_err(|error| error.to_string())
                    .and_then(|pointer| {
                        let native = unsafe {
                            (pointer as *const objc2_app_kit::NSWindow).as_ref()
                        }
                        .ok_or_else(|| "macOS 窗口不可用".to_string())?;
                        let current_alpha = native.alphaValue();
                        let next_alpha = desktop_alpha_guard()
                            .lock()
                            .map_err(|error| error.to_string())?
                            .apply(pointer as usize, parsed, current_alpha);
                        if let Some(alpha) = next_alpha {
                            native.setAlphaValue(alpha);
                            if alpha > 0.0 {
                                native.invalidateShadow();
                            }
                        }
                        Ok(())
                    });
                let _ = send.send(result);
            })
            .map_err(|error| error.to_string())?;
        receive
            .recv_timeout(std::time::Duration::from_secs(2))
            .map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        // Windows transparent WebView2 uses DirectComposition; CSS `switching`
        // hides content cleanly without touching HWND visibility (which flickers
        // the taskbar and fights WindowPinning) or WS_EX_LAYERED.
        let _ = (window, parsed, clamped_duration_ms);
        Ok(())
    }
}

#[tauri::command]
pub async fn set_window_topmost(window: tauri::WebviewWindow, enabled: bool) -> Result<(), String> {
    let pinning = window
        .state::<crate::window_pinning::WindowPinning>()
        .inner()
        .clone();
    pinning.configure(window, Some(enabled), None)
}

#[tauri::command]
pub async fn reassert_window_topmost(window: tauri::WebviewWindow) -> Result<(), String> {
    let pinning = window
        .state::<crate::window_pinning::WindowPinning>()
        .inner()
        .clone();
    pinning.configure(window, None, None)
}

#[tauri::command]
pub async fn set_window_pin_mode(
    window: tauri::WebviewWindow,
    compact: bool,
) -> Result<(), String> {
    let pinning = window
        .state::<crate::window_pinning::WindowPinning>()
        .inner()
        .clone();
    pinning.configure(window, None, Some(compact))
}

#[tauri::command]
pub async fn get_tasks(storage: StorageState<'_>) -> Result<ApiResponse<Vec<Task>>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.load_tasks() {
        Ok(tasks) => Ok(ApiResponse::success(tasks)),
        Err(e) => Ok(ApiResponse::error(format!("加载待办失败: {}", e))),
    }
}

#[tauri::command]
pub async fn create_task(
    request: CreateTaskRequest,
    storage: StorageState<'_>,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<Task>, String> {
    let created = {
        let storage = storage.lock().map_err(|e| e.to_string())?;

        let priority = request
            .priority
            .map(|p| Priority::from_string(&p))
            .unwrap_or(Priority::Medium);

        let task = Task::new(
            request.title,
            request.description,
            Some(priority),
            request.due_date,
            request.attachments,
            request.recurrence,
            false, // is_recurrence_child
            None,  // parent_task_id
        )
        .with_subtasks(request.subtasks);

        storage.add_task(task)
    };

    match created {
        Ok(task) => {
            sync.notify_local_task_created(&task);
            Ok(ApiResponse::success(task))
        }
        Err(e) => Ok(ApiResponse::error(format!("创建待办失败: {}", e))),
    }
}

#[tauri::command]
pub async fn update_task(
    id: String,
    updates: UpdateTaskRequest,
    storage: StorageState<'_>,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<Option<Task>>, String> {
    let (prev_task, result) = {
        let storage = storage.lock().map_err(|e| e.to_string())?;
        let prev = storage
            .load_tasks()
            .ok()
            .and_then(|list| list.into_iter().find(|t| t.id == id));
        let updated = storage.update_task(&id, &updates);
        (prev, updated)
    };

    match result {
        Ok(task) => {
            if let Some(ref updated_task) = task {
                sync.notify_local_task_updated(prev_task.as_ref(), updated_task);
            }
            Ok(ApiResponse::success(task))
        }
        Err(e) => Ok(ApiResponse::error(format!("更新待办失败: {}", e))),
    }
}

#[tauri::command]
pub async fn delete_task(
    id: String,
    storage: StorageState<'_>,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<bool>, String> {
    let result = {
        let storage = storage.lock().map_err(|e| e.to_string())?;
        storage.delete_task(&id)
    };

    match result {
        Ok(deleted) => {
            if deleted {
                sync.notify_local_task_deleted(&id);
                Ok(ApiResponse::success(true))
            } else {
                Ok(ApiResponse::error("待办不存在".to_string()))
            }
        }
        Err(e) => Ok(ApiResponse::error(format!("删除待办失败: {}", e))),
    }
}

#[tauri::command]
pub async fn get_task_stats(storage: StorageState<'_>) -> Result<ApiResponse<TaskStats>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.load_tasks() {
        Ok(tasks) => {
            let stats = storage.get_task_stats(&tasks);
            Ok(ApiResponse::success(stats))
        }
        Err(e) => Ok(ApiResponse::error(format!("获取统计信息失败: {}", e))),
    }
}

#[tauri::command]
pub async fn get_settings(storage: StorageState<'_>) -> Result<ApiResponse<Settings>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.load_settings() {
        Ok(settings) => Ok(ApiResponse::success(settings)),
        Err(e) => Ok(ApiResponse::error(format!("加载设置失败: {}", e))),
    }
}

#[tauri::command]
pub async fn update_settings(
    settings: Settings,
    storage: StorageState<'_>,
    lifecycle: State<'_, crate::window_lifecycle::WindowLifecycle>,
) -> Result<ApiResponse<Settings>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.save_settings(&settings) {
        Ok(_) => {
            lifecycle.set_close_to_tray(settings.close_to_tray);
            Ok(ApiResponse::success(settings))
        }
        Err(e) => Ok(ApiResponse::error(format!("保存设置失败: {}", e))),
    }
}

#[tauri::command]
pub async fn get_usage_data(
    storage: StorageState<'_>,
) -> Result<ApiResponse<Option<serde_json::Value>>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;
    match storage.load_usage_data() {
        Ok(data) => Ok(ApiResponse::success(data)),
        Err(e) => Ok(ApiResponse::error(format!("加载使用数据失败: {}", e))),
    }
}

#[tauri::command]
pub async fn save_usage_data(
    usage_data: serde_json::Value,
    pomodoro_only: Option<bool>,
    storage: StorageState<'_>,
) -> Result<ApiResponse<bool>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;
    let saved = if pomodoro_only == Some(true) {
        storage.save_pomodoro_state(&usage_data)
    } else {
        storage.save_usage_data(&usage_data)
    };
    match saved {
        Ok(_) => Ok(ApiResponse::success(true)),
        Err(e) => Ok(ApiResponse::error(format!("保存使用数据失败: {}", e))),
    }
}

#[tauri::command]
pub async fn clear_usage_data(storage: StorageState<'_>) -> Result<ApiResponse<bool>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;
    match storage.clear_usage_data() {
        Ok(_) => Ok(ApiResponse::success(true)),
        Err(e) => Ok(ApiResponse::error(format!("清除使用数据失败: {}", e))),
    }
}

#[tauri::command]
pub async fn export_data(storage: StorageState<'_>) -> Result<ApiResponse<String>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.load_tasks() {
        Ok(tasks) => match serde_json::to_string_pretty(&tasks) {
            Ok(json_data) => Ok(ApiResponse::success(json_data)),
            Err(e) => Ok(ApiResponse::error(format!("导出数据失败: {}", e))),
        },
        Err(e) => Ok(ApiResponse::error(format!("加载待办失败: {}", e))),
    }
}

#[tauri::command]
pub async fn import_data(
    json_data: String,
    storage: StorageState<'_>,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<bool>, String> {
    match serde_json::from_str::<Vec<Task>>(&json_data) {
        Ok(mut tasks) => {
            for task in &mut tasks {
                if let Some(subtasks) = task.subtasks.as_deref() {
                    task.subtasks = normalize_subtasks(subtasks);
                }
            }
            let (old_tasks, saved) = {
                let storage = storage.lock().map_err(|e| e.to_string())?;
                let old = storage.load_tasks().unwrap_or_default();
                let res = storage.save_tasks(&tasks);
                (old, res)
            };
            match saved {
                Ok(_) => {
                    sync.notify_local_tasks_bulk_replaced(&old_tasks, &tasks);
                    Ok(ApiResponse::success(true))
                }
                Err(e) => Ok(ApiResponse::error(format!("导入数据失败: {}", e))),
            }
        }
        Err(e) => Ok(ApiResponse::error(format!("解析数据失败: {}", e))),
    }
}

#[tauri::command]
pub async fn clear_all_data(
    storage: StorageState<'_>,
    lifecycle: State<'_, crate::window_lifecycle::WindowLifecycle>,
    sync: State<'_, SyncService>,
) -> Result<ApiResponse<bool>, String> {
    let old_tasks = {
        let storage = storage.lock().map_err(|e| e.to_string())?;
        let old = storage.load_tasks().unwrap_or_default();

        // 1. 清空 tasks.json
        if let Err(e) = storage.save_tasks(&[]) {
            return Ok(ApiResponse::error(format!("清空待办失败: {}", e)));
        }
        println!("[Clear] tasks.json 已清空");

        // 2. 重置 settings.json 为默认值
        let default_settings = crate::models::Settings::default();
        if let Err(e) = storage.save_settings(&default_settings) {
            return Ok(ApiResponse::error(format!("重置设置失败: {}", e)));
        }
        lifecycle.set_close_to_tray(default_settings.close_to_tray);
        println!("[Clear] settings.json 已重置");

        if let Err(e) = storage.clear_usage_data() {
            return Ok(ApiResponse::error(format!("清空使用数据失败: {}", e)));
        }
        println!("[Clear] usage.json 已清空");

        // 3. 删除 attachments 目录
        let attachments_dir = storage.get_attachments_dir();
        if attachments_dir.exists() {
            match std::fs::remove_dir_all(&attachments_dir) {
                Ok(_) => println!("[Clear] attachments 目录已删除"),
                Err(e) => println!("[Clear] 删除 attachments 目录失败: {}", e),
            }
            // 重新创建空的 attachments 目录
            if let Err(e) = storage.ensure_attachments_dir() {
                println!("[Clear] 重建 attachments 目录失败: {}", e);
            }
        }
        println!("[Clear] 所有数据已清除");
        old
    };

    sync.notify_local_tasks_bulk_replaced(&old_tasks, &[]);
    Ok(ApiResponse::success(true))
}

#[tauri::command]
pub async fn close_main_window(window: tauri::WebviewWindow) -> Result<(), String> {
    if window
        .state::<crate::window_lifecycle::WindowLifecycle>()
        .close_to_tray()
    {
        let pinning = window.state::<crate::window_pinning::WindowPinning>();
        pinning.set_hidden(true);
        if let Err(error) = window.hide() {
            pinning.set_hidden(false);
            return Err(error.to_string());
        }
        Ok(())
    } else {
        window.close().map_err(|error| error.to_string())
    }
}

#[tauri::command]
pub fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
pub async fn get_data_dir_path(storage: StorageState<'_>) -> Result<ApiResponse<String>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;
    let path = storage.get_data_dir_path();
    Ok(ApiResponse::success(path))
}

#[tauri::command]
pub async fn open_file_with_system(
    file_name: String,
    file_data: String,
    file_type: String,
) -> Result<ApiResponse<bool>, String> {
    let _ = file_type;
    use base64::{engine::general_purpose, Engine as _};
    use std::fs;

    // 创建临时文件
    let temp_dir = std::env::temp_dir();
    let safe_name = std::path::Path::new(&file_name)
        .file_name()
        .ok_or("无效文件名")?;
    let temp_dir = temp_dir.join(format!("semidone-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;
    let file_path = temp_dir.join(safe_name);

    // 解码 base64 数据
    match general_purpose::STANDARD.decode(&file_data) {
        Ok(decoded_data) => {
            // 写入临时文件
            match fs::write(&file_path, decoded_data) {
                Ok(_) => {
                    // 使用系统默认应用打开文件
                    #[cfg(target_os = "windows")]
                    {
                        let target = file_path.to_string_lossy().replace('/', "\\");
                        match std::process::Command::new("cmd")
                            .args(["/C", "start", "", &target])
                            .spawn()
                        {
                            Ok(_) => Ok(ApiResponse::success(true)),
                            Err(e) => Ok(ApiResponse::error(format!("打开文件失败: {}", e))),
                        }
                    }

                    #[cfg(target_os = "macos")]
                    {
                        match crate::macos_files::open_path(file_path.as_ref()) {
                            Ok(_) => Ok(ApiResponse::success(true)),
                            Err(e) => Ok(ApiResponse::error(format!("打开文件失败: {}", e))),
                        }
                    }

                    #[cfg(target_os = "linux")]
                    {
                        match std::process::Command::new("xdg-open")
                            .arg(&file_path)
                            .spawn()
                        {
                            Ok(_) => Ok(ApiResponse::success(true)),
                            Err(e) => Ok(ApiResponse::error(format!("打开文件失败: {}", e))),
                        }
                    }
                }
                Err(e) => Ok(ApiResponse::error(format!("写入临时文件失败: {}", e))),
            }
        }
        Err(e) => Ok(ApiResponse::error(format!("解码文件数据失败: {}", e))),
    }
}

#[tauri::command]
pub async fn open_file_by_path(file_path: String) -> Result<ApiResponse<bool>, String> {
    use std::path::Path;

    let path = Path::new(&file_path);
    if !path.exists() {
        return Ok(ApiResponse::error(format!("文件不存在: {}", file_path)));
    }

    // 使用系统默认应用打开文件
    #[cfg(target_os = "windows")]
    {
        let target = file_path.replace('/', "\\");
        match std::process::Command::new("cmd")
            .args(["/C", "start", "", &target])
            .spawn()
        {
            Ok(_) => Ok(ApiResponse::success(true)),
            Err(e) => Ok(ApiResponse::error(format!("打开文件失败: {}", e))),
        }
    }

    #[cfg(target_os = "macos")]
    {
        match crate::macos_files::open_path(file_path.as_ref()) {
            Ok(_) => Ok(ApiResponse::success(true)),
            Err(e) => Ok(ApiResponse::error(format!("打开文件失败: {}", e))),
        }
    }

    #[cfg(target_os = "linux")]
    {
        match std::process::Command::new("xdg-open")
            .arg(&file_path)
            .spawn()
        {
            Ok(_) => Ok(ApiResponse::success(true)),
            Err(e) => Ok(ApiResponse::error(format!("打开文件失败: {}", e))),
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        Ok(ApiResponse::error("不支持的平台".to_string()))
    }
}

#[tauri::command]
pub async fn open_folder_in_explorer(folder_path: String) -> Result<ApiResponse<bool>, String> {
    use std::path::Path;

    println!(
        "[Rust] open_folder_in_explorer 被调用，folder_path: {}",
        folder_path
    );

    // 规范化路径：统一使用正斜杠
    let normalized_path = folder_path.replace('\\', "/");
    let path = Path::new(&normalized_path);
    println!("[Rust] normalized path: {}", normalized_path);
    println!("[Rust] path exists: {}", path.exists());
    println!("[Rust] path is_dir: {}", path.is_dir());

    // 确保目录存在
    if !path.exists() {
        // 尝试创建目录
        println!("[Rust] 目录不存在，尝试创建...");
        match std::fs::create_dir_all(path) {
            Ok(_) => println!("[Rust] 目录创建成功"),
            Err(e) => {
                println!("[Rust] 目录创建失败: {}", e);
                return Ok(ApiResponse::error(format!("目录不存在且创建失败: {}", e)));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        // 使用 explorer.exe 打开文件夹
        // Windows 需要反斜杠路径
        let target_for_explorer = normalized_path.replace('/', "\\");
        let target = if path.is_dir() {
            println!("[Rust] 打开目录: {}", target_for_explorer);
            target_for_explorer.clone()
        } else {
            println!("[Rust] 路径不是目录，获取父目录");
            path.parent()
                .map(|p| p.to_string_lossy().replace('/', "\\"))
                .unwrap_or(target_for_explorer.clone())
        };

        println!("[Rust] explorer.exe target path: {}", target);

        match std::process::Command::new("explorer.exe")
            .arg(&target)
            .spawn()
        {
            Ok(_) => {
                println!("[Rust] explorer.exe 启动成功");
                Ok(ApiResponse::success(true))
            }
            Err(e) => {
                println!("[Rust] explorer.exe 启动失败: {}", e);
                Ok(ApiResponse::error(format!("打开文件夹失败: {}", e)))
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        match crate::macos_files::open_path(std::path::Path::new(&folder_path)) {
            Ok(_) => Ok(ApiResponse::success(true)),
            Err(e) => Ok(ApiResponse::error(format!("打开文件夹失败: {}", e))),
        }
    }

    #[cfg(target_os = "linux")]
    {
        match std::process::Command::new("xdg-open")
            .arg(&folder_path)
            .spawn()
        {
            Ok(_) => Ok(ApiResponse::success(true)),
            Err(e) => Ok(ApiResponse::error(format!("打开文件夹失败: {}", e))),
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        Ok(ApiResponse::error("不支持的平台".to_string()))
    }
}

fn move_data_file(
    old_dir: &std::path::Path,
    new_dir: &std::path::Path,
    file_name: &str,
) -> Result<(), String> {
    let old_file = old_dir.join(file_name);
    if !old_file.exists() {
        return Ok(());
    }

    let new_file = new_dir.join(file_name);
    if let Err(rename_error) = std::fs::rename(&old_file, &new_file) {
        if let Err(copy_error) = std::fs::copy(&old_file, &new_file) {
            return Err(format!(
                "移动 {file_name} 失败: {rename_error} / {copy_error}"
            ));
        }
        let _ = std::fs::remove_file(&old_file);
    }
    println!("[Storage] {file_name} moved");
    Ok(())
}

fn migrate_core_data_files(
    old_dir: &std::path::Path,
    new_dir: &std::path::Path,
) -> Result<(), String> {
    for file_name in [
        "tasks.json",
        "settings.json",
        "usage.json",
        "sync_state.json",
        "sync_identity.json",
    ] {
        move_data_file(old_dir, new_dir, file_name)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn migrate_data_dir(
    new_path: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<bool>, String> {
    if cfg!(feature = "app-store") {
        return Ok(ApiResponse::error(
            "商店版的数据保存在应用容器内，不能更改目录".into(),
        ));
    }
    println!("[Storage] migrate_data_dir called, new_path: {}", new_path);

    let mut storage = storage.lock().map_err(|e| e.to_string())?;
    let old_path = storage.get_data_dir_path();
    println!("[Storage] old_path: {}", old_path);

    let new_path_buf = std::path::PathBuf::from(&new_path);

    // 创建新目录
    if let Err(e) = std::fs::create_dir_all(&new_path_buf) {
        return Ok(ApiResponse::error(format!("创建新目录失败: {}", e)));
    }

    // 移动核心数据文件（跨盘符时 rename 可能失败，用 copy+delete 兜底）
    if let Err(error) = migrate_core_data_files(std::path::Path::new(&old_path), &new_path_buf) {
        return Ok(ApiResponse::error(error));
    }

    // 更新新目录 settings 中的 data_dir
    let new_settings = new_path_buf.join("settings.json");
    if new_settings.exists() {
        // 更新新目录 settings 中的 data_dir
        if let Ok(settings_content) = std::fs::read_to_string(&new_settings) {
            if let Ok(mut settings) =
                serde_json::from_str::<crate::models::Settings>(&settings_content)
            {
                settings.data_dir = Some(new_path.clone());
                if let Ok(new_settings_content) = serde_json::to_string_pretty(&settings) {
                    if let Err(e) = std::fs::write(&new_settings, &new_settings_content) {
                        println!("[Storage] 更新 settings data_dir 失败: {}", e);
                    } else {
                        println!("[Storage] settings data_dir 已更新为: {}", new_path);
                    }
                }
            }
        }
    }

    // 移动 attachments 目录
    let old_attachments = std::path::Path::new(&old_path).join("attachments");
    if old_attachments.exists() {
        let new_attachments = new_path_buf.join("attachments");
        // 跨盘符时 rename 可能失败，用 copy+delete 兜底
        if let Err(e) = std::fs::rename(&old_attachments, &new_attachments) {
            if let Err(e2) = copy_dir_recursive(&old_attachments, &new_attachments) {
                return Ok(ApiResponse::error(format!(
                    "移动 attachments 目录失败: {} / {}",
                    e, e2
                )));
            }
            let _ = std::fs::remove_dir_all(&old_attachments);
        }
        println!("[Storage] attachments moved");
    }

    // 删除旧数据目录（如果为空）
    let old_dir = std::path::Path::new(&old_path);
    if old_dir.exists() {
        let _ = std::fs::remove_dir_all(old_dir);
        println!("[Storage] 旧数据目录已删除: {}", old_path);
    }

    // 更新 storage 的数据目录
    if let Err(e) = storage.set_data_dir(new_path_buf) {
        return Ok(ApiResponse::error(format!("更新数据目录失败: {}", e)));
    }

    if let Err(e) = storage.sync_bootstrap_settings() {
        return Ok(ApiResponse::error(format!("同步启动配置失败: {}", e)));
    }

    println!("[Storage] migrate_data_dir completed successfully");
    Ok(ApiResponse::success(true))
}

fn copy_dir_recursive(src: &std::path::Path, dst: &std::path::Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &dst.join(entry.file_name()))?;
        } else {
            std::fs::copy(entry.path(), dst.join(entry.file_name()))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn get_autostart_enabled(app: tauri::AppHandle) -> Result<ApiResponse<bool>, String> {
    match crate::autostart::is_enabled(&app) {
        Ok(enabled) => Ok(ApiResponse::success(enabled)),
        Err(error) => Ok(ApiResponse::error(format!("获取自启动状态失败: {error}"))),
    }
}

#[tauri::command]
pub async fn set_autostart_enabled(
    app: tauri::AppHandle,
    enabled: bool,
) -> Result<ApiResponse<bool>, String> {
    match crate::autostart::set_enabled(&app, enabled) {
        Ok(actual) => Ok(ApiResponse::success(actual)),
        Err(error) if error == crate::autostart::DEVELOPMENT_ERROR => Ok(ApiResponse::error(error)),
        Err(error) => Ok(ApiResponse::error(format!("设置自启动状态失败: {error}"))),
    }
}

#[tauri::command]
pub async fn save_attachment(
    task_id: String,
    attachment_id: String,
    file_name: String,
    file_data: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<String>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.save_attachment(&task_id, &attachment_id, &file_name, &file_data) {
        Ok(relative_path) => Ok(ApiResponse::success(relative_path)),
        Err(e) => Ok(ApiResponse::error(format!("保存附件失败: {}", e))),
    }
}

#[tauri::command]
pub async fn get_attachment_path(
    relative_path: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<String>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.get_attachment_path(&relative_path) {
        Ok(full_path) => Ok(ApiResponse::success(
            full_path.to_string_lossy().to_string(),
        )),
        Err(e) => Ok(ApiResponse::error(format!("获取附件路径失败: {}", e))),
    }
}

#[tauri::command]
pub async fn get_attachment_as_base64(
    relative_path: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<String>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.get_attachment_as_base64(&relative_path) {
        Ok(base64_data) => Ok(ApiResponse::success(base64_data)),
        Err(e) => Ok(ApiResponse::error(format!("读取附件失败: {}", e))),
    }
}

#[tauri::command]
pub async fn delete_attachment(
    relative_path: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<bool>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.delete_attachment(&relative_path) {
        Ok(_) => Ok(ApiResponse::success(true)),
        Err(e) => Ok(ApiResponse::error(format!("删除附件失败: {}", e))),
    }
}

#[tauri::command]
pub async fn delete_task_attachments(
    task_id: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<bool>, String> {
    let storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.delete_task_attachments(&task_id) {
        Ok(_) => Ok(ApiResponse::success(true)),
        Err(e) => Ok(ApiResponse::error(format!("删除任务附件失败: {}", e))),
    }
}

#[tauri::command]
pub async fn set_data_dir(
    path: String,
    storage: StorageState<'_>,
) -> Result<ApiResponse<bool>, String> {
    if cfg!(feature = "app-store") {
        return Ok(ApiResponse::error("商店版不能更改数据目录".into()));
    }
    let mut storage = storage.lock().map_err(|e| e.to_string())?;

    match storage.set_data_dir(std::path::PathBuf::from(path)) {
        Ok(_) => Ok(ApiResponse::success(true)),
        Err(e) => Ok(ApiResponse::error(format!("设置数据目录失败: {}", e))),
    }
}

#[cfg(test)]
mod tests {
    use super::{
        clamp_expansion_duration_ms, migrate_core_data_files, DesktopWindowAlphaGuard,
        WindowExpansionPhase,
    };
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn window_expansion_phase_parses_known_phases_and_clamps_duration() {
        assert_eq!(
            WindowExpansionPhase::parse("prepare").unwrap().as_ffi_code(),
            0
        );
        assert_eq!(
            WindowExpansionPhase::parse("reveal").unwrap().as_ffi_code(),
            1
        );
        assert_eq!(
            WindowExpansionPhase::parse("reset").unwrap().as_ffi_code(),
            2
        );
        assert_eq!(
            WindowExpansionPhase::parse("collapse").unwrap().as_ffi_code(),
            3
        );
        assert_eq!(
            WindowExpansionPhase::parse("logo-reveal")
                .unwrap()
                .as_ffi_code(),
            4
        );
        assert!(WindowExpansionPhase::parse("unknown").is_err());
        assert_eq!(clamp_expansion_duration_ms(0), 0.0);
        assert_eq!(clamp_expansion_duration_ms(185), 185.0);
        assert_eq!(clamp_expansion_duration_ms(999), 400.0);
    }

    #[test]
    fn desktop_window_alpha_guard_hides_and_restores_without_losing_original_alpha() {
        let mut guard = DesktopWindowAlphaGuard::default();
        let window_key = 0x1234usize;

        // Happy path: prepare -> reveal -> idempotent reset.
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Prepare, 0.95),
            Some(0.0)
        );
        // Repeated prepare while already hidden must keep original alpha (0.95), not 0.0.
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Prepare, 0.0),
            Some(0.0)
        );
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Collapse, 0.0),
            None
        );
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Reveal, 0.0),
            Some(0.95)
        );
        // Subsequent reset is a safe no-op once already restored.
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Reset, 0.95),
            None
        );

        // Error recovery: if reveal never ran, reset restores alpha safely; non-positive initial alpha falls back to 1.0.
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Prepare, 0.0),
            Some(0.0)
        );
        assert_eq!(
            guard.apply(window_key, WindowExpansionPhase::Reset, 0.0),
            Some(1.0)
        );
    }

    #[test]
    fn data_directory_migration_moves_usage_with_tasks_and_settings() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock should be valid")
            .as_nanos();
        let root = std::env::temp_dir().join(format!("semidone-migration-{unique}"));
        let old_dir = root.join("old");
        let new_dir = root.join("new");
        fs::create_dir_all(&old_dir).expect("old test directory should be created");
        fs::create_dir_all(&new_dir).expect("new test directory should be created");

        for file_name in ["tasks.json", "settings.json", "usage.json"] {
            fs::write(old_dir.join(file_name), format!("{file_name} content"))
                .expect("test data should be written");
        }

        migrate_core_data_files(&old_dir, &new_dir).expect("core data migration should succeed");

        for file_name in ["tasks.json", "settings.json", "usage.json"] {
            assert!(
                new_dir.join(file_name).exists(),
                "{file_name} should be migrated"
            );
            assert!(
                !old_dir.join(file_name).exists(),
                "old {file_name} should be removed"
            );
        }

        fs::remove_dir_all(root).expect("test directory should be cleaned up");
    }
}

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimePlatformInfo {
    pub os: String,
    pub arch: String,
    pub macos_major_version: Option<u32>,
    pub use_macos_legacy_glass: bool,
}

pub fn should_use_macos_legacy_glass(
    os: &str,
    arch: &str,
    macos_major_version: Option<u32>,
) -> bool {
    if os != "macos" {
        return false;
    }
    if arch != "aarch64" {
        return true;
    }
    macos_major_version.map(|major| major < 26).unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn detect_macos_major_version() -> Option<u32> {
    let major = objc2_foundation::NSProcessInfo::processInfo()
        .operatingSystemVersion()
        .majorVersion;
    u32::try_from(major).ok().filter(|&v| v > 0)
}

#[cfg(not(target_os = "macos"))]
fn detect_macos_major_version() -> Option<u32> {
    None
}

#[tauri::command]
pub fn get_runtime_platform_info() -> RuntimePlatformInfo {
    let os = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let macos_major_version = detect_macos_major_version();
    let use_macos_legacy_glass = should_use_macos_legacy_glass(&os, &arch, macos_major_version);
    RuntimePlatformInfo {
        os,
        arch,
        macos_major_version,
        use_macos_legacy_glass,
    }
}

#[tauri::command]
pub fn is_primary_mouse_down() -> bool {
    #[cfg(target_os = "macos")]
    {
        objc2_app_kit::NSEvent::pressedMouseButtons() & 1 != 0
    }
    #[cfg(not(target_os = "macos"))]
    {
        false
    }
}

#[cfg(test)]
mod runtime_platform_tests {
    use super::should_use_macos_legacy_glass;

    #[test]
    fn enables_legacy_glass_on_macos_under_26_or_intel_only() {
        assert!(!should_use_macos_legacy_glass("macos", "aarch64", Some(26)));
        assert!(!should_use_macos_legacy_glass("macos", "aarch64", Some(27)));
        assert!(should_use_macos_legacy_glass("macos", "aarch64", Some(15)));
        assert!(should_use_macos_legacy_glass("macos", "x86_64", Some(26)));
        assert!(should_use_macos_legacy_glass("macos", "x86_64", Some(15)));
        assert!(!should_use_macos_legacy_glass("windows", "x86_64", None));
    }
}
