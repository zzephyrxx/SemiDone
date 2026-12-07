use tauri::{menu::MenuItem, AppHandle, Manager, State};

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct AppLanguageLabels {
    pub(crate) title: &'static str,
    pub(crate) show_window: &'static str,
    pub(crate) quit: &'static str,
}

pub(crate) fn labels(language: &str) -> AppLanguageLabels {
    if language == "zh-CN" {
        AppLanguageLabels {
            title: "事半·SemiDone",
            show_window: "显示窗口",
            quit: "退出",
        }
    } else {
        AppLanguageLabels {
            title: "SemiDone",
            show_window: "Show Window",
            quit: "Quit",
        }
    }
}

pub(crate) struct TrayMenuItems {
    pub(crate) show_window: MenuItem<tauri::Wry>,
    pub(crate) quit: MenuItem<tauri::Wry>,
}

#[tauri::command]
pub(crate) fn set_app_language(
    app: AppHandle,
    menu: State<'_, TrayMenuItems>,
    language: String,
) -> tauri::Result<()> {
    let labels = labels(&language);
    // Update the shared items in place. The macOS click handler retains this NSMenu.
    menu.show_window.set_text(labels.show_window)?;
    menu.quit.set_text(labels.quit)?;
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_tooltip(Some(labels.title))?;
    }
    if let Some(window) = app.get_webview_window("main") {
        window.set_title(labels.title)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_chinese_and_english_tray_and_window_labels() {
        assert_eq!(
            labels("zh-CN"),
            AppLanguageLabels {
                title: "事半·SemiDone",
                show_window: "显示窗口",
                quit: "退出",
            }
        );
        assert_eq!(
            labels("en-US"),
            AppLanguageLabels {
                title: "SemiDone",
                show_window: "Show Window",
                quit: "Quit",
            }
        );
        assert_eq!(labels("unexpected"), labels("en-US"));
    }
}
