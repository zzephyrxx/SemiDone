mod app_language;
mod autostart;
mod commands;
#[cfg(target_os = "macos")]
mod macos_files;
#[cfg(target_os = "macos")]
mod macos_tray;
mod models;
mod storage;
mod sync;
mod window_interaction;
mod window_lifecycle;
mod window_pinning;

use std::sync::{Arc, Mutex};
use storage::Storage;
use sync::{SyncEventEmitter, SyncService};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};
#[cfg(not(feature = "app-store"))]
use tauri_plugin_autostart::MacosLauncher;
#[cfg(all(feature = "app-store", target_os = "macos"))]
mod app_store;
use window_lifecycle::WindowLifecycle;
use window_pinning::{show_main_window, WindowPinning};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(WindowPinning::default())
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let pinning = window.state::<WindowPinning>();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    if !window.state::<WindowLifecycle>().close_to_tray() {
                        return;
                    }
                    // Keep the window/WebView alive. Only the explicit quit
                    // action exits the process while this preference is on.
                    api.prevent_close();
                    pinning.set_hidden(true);
                    if let Err(error) = window.hide() {
                        log::warn!("Failed to hide window: {error}");
                        pinning.set_hidden(false);
                    }
                }
                WindowEvent::Destroyed => pinning.stop(),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_language::set_app_language,
            commands::notify_pomodoro,
            commands::set_window_expansion_phase,
            commands::set_native_zen_panel,
            commands::set_window_topmost,
            commands::set_window_pin_mode,
            commands::is_primary_mouse_down,
            commands::get_runtime_platform_info,
            commands::get_tasks,
            commands::reassert_window_topmost,
            commands::create_task,
            commands::update_task,
            commands::delete_task,
            commands::get_task_stats,
            commands::get_settings,
            commands::update_settings,
            commands::get_usage_data,
            commands::save_usage_data,
            commands::clear_usage_data,
            commands::export_data,
            commands::import_data,
            commands::clear_all_data,
            commands::exit_app,
            commands::close_main_window,
            commands::get_data_dir_path,
            commands::open_file_with_system,
            commands::open_file_by_path,
            commands::open_folder_in_explorer,
            commands::get_autostart_enabled,
            commands::set_autostart_enabled,
            commands::save_attachment,
            commands::get_attachment_path,
            commands::get_attachment_as_base64,
            commands::delete_attachment,
            commands::delete_task_attachments,
            commands::set_data_dir,
            commands::migrate_data_dir,
            sync::commands::get_sync_status,
            sync::commands::set_sync_enabled,
            sync::commands::set_sync_mode,
            sync::commands::set_sync_device_name,
            sync::commands::start_pairing_host,
            sync::commands::cancel_pairing_host,
            sync::commands::start_peer_discovery,
            sync::commands::stop_peer_discovery,
            sync::commands::list_discovered_peers,
            sync::commands::pair_with_peer,
            sync::commands::trigger_manual_sync,
            sync::commands::unpair_peer
        ])
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            #[cfg(feature = "app-store")]
            let storage = Storage::new_in_container(app.path().app_data_dir()?)
                .map_err(|error| std::io::Error::other(error.to_string()))?;
            #[cfg(not(feature = "app-store"))]
            let storage =
                Storage::new().map_err(|error| std::io::Error::other(error.to_string()))?;
            let settings = storage.load_settings().unwrap_or_default();
            let labels = app_language::labels(match settings.language {
                models::LanguageSetting::ZhCn => "zh-CN",
                _ => "en-US",
            });
            let close_to_tray = settings.close_to_tray;
            let shared_storage = Arc::new(Mutex::new(storage));
            let sync_app_handle = app.handle().clone();
            let sync_emitter: SyncEventEmitter = Arc::new(move |event, payload| {
                let _ = sync_app_handle.emit(event, payload);
            });
            let sync_service = SyncService::new(Arc::clone(&shared_storage), Some(sync_emitter));
            app.manage(shared_storage);
            app.manage(sync_service.clone());
            app.manage(WindowLifecycle::new(close_to_tray));
            tauri::async_runtime::spawn(async move {
                sync_service.start_if_enabled().await;
            });
            if let Err(error) = autostart::refresh_existing_registration(app.handle()) {
                log::warn!("Failed to refresh autostart registration: {error}");
            }
            #[cfg(all(target_os = "macos", not(feature = "app-store")))]
            app.handle().plugin(tauri_nspanel::init())?;
            if let Some(window) = app.get_webview_window("main") {
                window.set_title(labels.title)?;
                window_interaction::install(&window).map_err(std::io::Error::other)?;
                app.state::<WindowPinning>()
                    .start(window)
                    .map_err(std::io::Error::other)?;
            }
            #[cfg(target_os = "macos")]
            app.set_menu(Menu::default(app.handle())?)?;

            let show_item = MenuItem::with_id(app, "show", labels.show_window, true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", labels.quit, true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;
            #[cfg(target_os = "macos")]
            let tray_icon = include_bytes!("../icons/tray-macos.png").as_slice();
            #[cfg(not(target_os = "macos"))]
            let tray_icon = include_bytes!("../icons/tray-logo.png").as_slice();
            let tray = TrayIconBuilder::with_id("main")
                .tooltip(labels.title)
                .icon(tauri::image::Image::from_bytes(tray_icon)?)
                .icon_as_template(cfg!(target_os = "macos"))
                .menu(&menu)
                // Left press restores immediately on macOS; only right-click opens the menu.
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    let restore_on = if cfg!(target_os = "macos") {
                        tauri::tray::MouseButtonState::Down
                    } else {
                        tauri::tray::MouseButtonState::Up
                    };
                    if matches!(
                        event,
                        TrayIconEvent::Click {
                            button: tauri::tray::MouseButton::Left,
                            button_state,
                            ..
                        } if button_state == restore_on
                    ) {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;
            #[cfg(target_os = "macos")]
            macos_tray::install(&tray)?;
            app.manage(tray);
            app.manage(app_language::TrayMenuItems {
                show_window: show_item,
                quit: quit_item,
            });
            if std::env::args().any(|arg| arg == "--hidden") {
                if let Some(window) = app.get_webview_window("main") {
                    app.state::<WindowPinning>().set_hidden(true);
                    window.hide()?;
                }
            }

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        });
    #[cfg(not(feature = "app-store"))]
    let builder = builder
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ));
    let app = builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app, event| {
        #[cfg(target_os = "macos")]
        if matches!(event, tauri::RunEvent::Reopen { .. }) {
            show_main_window(app);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app, event);
    });
}
