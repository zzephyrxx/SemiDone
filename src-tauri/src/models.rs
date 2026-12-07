use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subtask {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub order: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, serde_json::Value>,
}

pub fn normalize_subtasks(subtasks: &[Subtask]) -> Option<Vec<Subtask>> {
    let now = Utc::now().to_rfc3339();
    let cleaned: Vec<Subtask> = subtasks
        .iter()
        .filter_map(|item| {
            let title = item.title.trim();
            if title.is_empty() {
                return None;
            }
            let id = if item.id.trim().is_empty() {
                uuid::Uuid::new_v4().to_string()
            } else {
                item.id.trim().to_string()
            };
            let created_at = item
                .created_at
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .or_else(|| Some(now.clone()));
            let updated_at = item
                .updated_at
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .or_else(|| Some(now.clone()));
            Some(Subtask {
                id,
                title: title.to_string(),
                completed: item.completed,
                order: 0,
                created_at,
                updated_at,
                extra: item.extra.clone(),
            })
        })
        .enumerate()
        .map(|(index, mut item)| {
            item.order = index as i32;
            item
        })
        .collect();

    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Attachment {
    pub id: String,
    pub name: String,
    pub size: u64,
    #[serde(rename = "type")]
    pub file_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(rename = "createdAt")]
    pub created_at: String,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, serde_json::Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Priority {
    High,
    Medium,
    Low,
}

#[allow(dead_code)]
impl Priority {
    pub fn to_string(&self) -> String {
        match self {
            Priority::High => "high".to_string(),
            Priority::Medium => "medium".to_string(),
            Priority::Low => "low".to_string(),
        }
    }

    pub fn from_string(s: &str) -> Self {
        match s {
            "high" => Priority::High,
            "medium" => Priority::Medium,
            "low" => Priority::Low,
            _ => Priority::Medium,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RecurrenceType {
    Day,
    Week,
    Month,
}

#[allow(dead_code)]
impl RecurrenceType {
    pub fn to_string(&self) -> String {
        match self {
            RecurrenceType::Day => "day".to_string(),
            RecurrenceType::Week => "week".to_string(),
            RecurrenceType::Month => "month".to_string(),
        }
    }

    pub fn from_string(s: &str) -> Self {
        match s {
            "day" => RecurrenceType::Day,
            "week" => RecurrenceType::Week,
            "month" => RecurrenceType::Month,
            _ => RecurrenceType::Day,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecurrenceRule {
    #[serde(rename = "type")]
    pub recurrence_type: RecurrenceType,
    pub interval: u32,
    #[serde(rename = "daysOfWeek", skip_serializing_if = "Option::is_none")]
    pub days_of_week: Option<Vec<u32>>, // 周几重复 (0=周日, 1=周一...6=周六)
    #[serde(rename = "daysOfMonth", skip_serializing_if = "Option::is_none")]
    pub days_of_month: Option<Vec<u32>>, // 每月几天 (1-31)，支持多选
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Pink,
}

#[allow(dead_code)]
impl Theme {
    pub fn to_string(&self) -> String {
        match self {
            Theme::Light => "light".to_string(),
            Theme::Pink => "pink".to_string(),
        }
    }

    pub fn from_string(s: &str) -> Self {
        match s {
            "light" => Theme::Light,
            "pink" => Theme::Pink,
            _ => Theme::Light,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub completed: bool,
    pub priority: Priority,
    #[serde(rename = "dueDate")]
    pub due_date: Option<String>,
    #[serde(rename = "createdAt")]
    pub created_at: String,
    #[serde(rename = "updatedAt")]
    pub updated_at: String,
    #[serde(
        rename = "completedAt",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub completed_at: Option<String>,
    #[serde(rename = "isPinned", default)]
    pub is_pinned: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub attachments: Option<Vec<Attachment>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtasks: Option<Vec<Subtask>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recurrence: Option<RecurrenceRule>,
    #[serde(rename = "isRecurrenceChild", default)]
    pub is_recurrence_child: bool,
    #[serde(rename = "parentTaskId", skip_serializing_if = "Option::is_none")]
    pub parent_task_id: Option<String>,
    #[serde(rename = "recurrenceChildCreated", default)]
    pub recurrence_child_created: bool,
    #[serde(flatten, default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, serde_json::Value>,
}

impl Task {
    pub fn new(
        title: String,
        description: Option<String>,
        priority: Option<Priority>,
        due_date: Option<String>,
        attachments: Option<Vec<Attachment>>,
        recurrence: Option<RecurrenceRule>,
        is_recurrence_child: bool,
        parent_task_id: Option<String>,
    ) -> Self {
        let now = Utc::now().to_rfc3339();
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            title,
            description,
            completed: false,
            priority: priority.unwrap_or(Priority::Medium),
            due_date,
            created_at: now.clone(),
            updated_at: now,
            completed_at: None,
            is_pinned: false,
            attachments,
            subtasks: None,
            recurrence,
            is_recurrence_child,
            parent_task_id,
            recurrence_child_created: false,
            extra: BTreeMap::new(),
        }
    }

    pub fn with_subtasks(mut self, subtasks: Option<Vec<Subtask>>) -> Self {
        self.subtasks = subtasks.as_deref().and_then(normalize_subtasks);
        self
    }

    pub fn update(&mut self) {
        self.updated_at = Utc::now().to_rfc3339();
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct LiquidGlassSettings {
    pub enabled: bool,
    pub blur: u8,
    pub refraction: u8,
    pub dispersion: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub strength: Option<f64>,
    #[serde(rename = "rimWidth", default, skip_serializing_if = "Option::is_none")]
    pub rim_width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub magnify: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<String>,
}

impl Default for LiquidGlassSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            blur: 9,
            refraction: 0,
            dispersion: false,
            strength: Some(0.0),
            rim_width: Some(0.1),
            magnify: Some(0.0),
            preset: Some("standard".to_string()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ZenModeSettings {
    pub enabled: bool,
    pub active: bool,
    pub font_size: u8,
    pub text_color: String,
    pub row_color: String,
    pub background_color: String,
    pub background_opacity: u8,
    pub row_opacity: u8,
}

impl Default for ZenModeSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            active: false,
            font_size: 15,
            text_color: "#f1f5f9".to_string(),
            row_color: "#ffffff".to_string(),
            background_color: "#0f172a".to_string(),
            background_opacity: 65,
            row_opacity: 8,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct LegacySceneFont {
    #[serde(skip_serializing_if = "Option::is_none")]
    zh: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    en: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct LegacyFontScenes {
    #[serde(skip_serializing_if = "Option::is_none")]
    ui: Option<LegacySceneFont>,
    #[serde(skip_serializing_if = "Option::is_none")]
    task: Option<LegacySceneFont>,
    #[serde(skip_serializing_if = "Option::is_none")]
    zen: Option<LegacySceneFont>,
    #[serde(skip_serializing_if = "Option::is_none")]
    numeric: Option<LegacySceneFont>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum NumericFontInput {
    Id(String),
    Legacy(LegacySceneFont),
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct FontConfigInput {
    zh: Option<String>,
    en: Option<String>,
    numeric: Option<NumericFontInput>,
    ui: Option<LegacySceneFont>,
    task: Option<LegacySceneFont>,
    zen: Option<LegacySceneFont>,
    legacy_scenes: LegacyFontScenes,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "FontConfigInput", rename_all = "camelCase")]
pub struct FontConfig {
    pub zh: String,
    pub en: String,
    pub numeric: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    legacy_scenes: Option<LegacyFontScenes>,
}

impl From<FontConfigInput> for FontConfig {
    fn from(input: FontConfigInput) -> Self {
        const ZH: &[&str] = &["system", "lxgw-wenkai", "heiti", "kaiti", "rounded"];
        const EN: &[&str] = &[
            "system", "inter", "lora", "jetbrains-mono", "system-classic", "system-serif",
            "system-mono",
        ];

        let (numeric, legacy_numeric) = match input.numeric {
            Some(NumericFontInput::Id(id)) => (Some(id), None),
            Some(NumericFontInput::Legacy(scene)) => (None, Some(scene)),
            None => (None, None),
        };
        let legacy = LegacyFontScenes {
            ui: input.legacy_scenes.ui.or(input.ui),
            task: input.legacy_scenes.task.or(input.task),
            zen: input.legacy_scenes.zen.or(input.zen),
            numeric: input.legacy_scenes.numeric.or(legacy_numeric),
        };
        // Prefer the UI choice, then fall back to a customized task or Zen choice.
        let scenes = [&legacy.ui, &legacy.task, &legacy.zen];
        let shared_font = |active: Option<String>,
                           read: fn(&LegacySceneFont) -> Option<&str>,
                           allowed: &[&str]| {
            active
                .filter(|id| allowed.contains(&id.as_str()))
                .or_else(|| {
                    scenes
                        .iter()
                        .filter_map(|scene| scene.as_ref().and_then(read))
                        .find(|id| *id != "system" && allowed.contains(id))
                        .map(str::to_owned)
                })
                .unwrap_or_else(|| "system".into())
        };
        let numeric = numeric
            .as_deref()
            .filter(|id| EN.contains(id))
            .or_else(|| {
                legacy.numeric.as_ref()?.en.as_deref().filter(|id| EN.contains(id))
            })
            .unwrap_or("system")
            .to_owned();

        Self {
            zh: shared_font(input.zh, |scene| scene.zh.as_deref(), ZH),
            en: shared_font(input.en, |scene| scene.en.as_deref(), EN),
            numeric,
            legacy_scenes: (legacy != LegacyFontScenes::default()).then_some(legacy),
        }
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LanguageSetting {
    #[serde(rename = "zh-CN", alias = "zh")]
    ZhCn,
    #[serde(rename = "en-US", alias = "en")]
    EnUs,
    #[default]
    #[serde(rename = "system", other)]
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub theme: String,
    #[serde(rename = "accentColor", default, skip_serializing_if = "Option::is_none")]
    pub accent_color: Option<String>,
    #[serde(rename = "fontScale", default = "default_font_scale")]
    pub font_scale: u16,
    #[serde(rename = "fontConfig", default, skip_serializing_if = "Option::is_none")]
    pub font_config: Option<FontConfig>,
    #[serde(default)]
    pub language: LanguageSetting,
    #[serde(rename = "animationsEnabled", default = "default_animations_enabled")]
    pub animations_enabled: bool,
    #[serde(rename = "floatingBallAnimationEnabled", default = "default_animations_enabled")]
    pub floating_ball_animation_enabled: bool,
    #[serde(rename = "windowShadowEnabled", default, skip_serializing_if = "Option::is_none")]
    pub window_shadow_enabled: Option<bool>,
    #[serde(rename = "liquidGlass", default)]
    pub liquid_glass: LiquidGlassSettings,
    #[serde(rename = "zenMode", alias = "minimalMode", default)]
    pub zen_mode: ZenModeSettings,
    pub notifications: bool,
    #[serde(rename = "autoSave")]
    pub auto_save: bool,
    #[serde(rename = "isPinned")]
    pub is_pinned: bool,
    #[serde(rename = "isCollapsed")]
    pub is_collapsed: bool,
    #[serde(rename = "collapseMode", default = "default_collapse_mode")]
    pub collapse_mode: String,
    #[serde(rename = "useCapsuleMode", default)]
    pub use_capsule_mode: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar: Option<String>,
    #[serde(rename = "isEdgeSnapped", default)]
    pub is_edge_snapped: bool,
    #[serde(rename = "edgePosition", default = "default_edge_position")]
    pub edge_position: String,
    #[serde(rename = "autoStart", default)]
    pub auto_start: bool,
    #[serde(rename = "closeToTray", default = "default_close_to_tray")]
    pub close_to_tray: bool,
    #[serde(rename = "usageTrackingEnabled", default = "default_usage_tracking_enabled")]
    pub usage_tracking_enabled: bool,
    #[serde(rename = "dataDir", skip_serializing_if = "Option::is_none")]
    pub data_dir: Option<String>,
}

fn default_collapse_mode() -> String {
    "expanded".to_string()
}

fn default_font_scale() -> u16 {
    100
}
fn default_animations_enabled() -> bool {
    true
}

fn default_close_to_tray() -> bool {
    true
}

fn default_usage_tracking_enabled() -> bool {
    true
}

fn default_edge_position() -> String {
    "right".to_string()
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "light".to_string(),
            accent_color: None,
            font_scale: default_font_scale(),
            font_config: None,
            language: LanguageSetting::default(),
            animations_enabled: true,
            floating_ball_animation_enabled: true,
            window_shadow_enabled: None,
            liquid_glass: LiquidGlassSettings::default(),
            zen_mode: ZenModeSettings::default(),
            notifications: true,
            auto_save: true,
            is_pinned: false,
            is_collapsed: false,
            collapse_mode: default_collapse_mode(),
            use_capsule_mode: false,
            username: None,
            avatar: None,
            is_edge_snapped: false,
            edge_position: default_edge_position(),
            auto_start: false,
            close_to_tray: true,
            usage_tracking_enabled: true,
            data_dir: None,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateTaskRequest {
    pub title: String,
    pub description: Option<String>,
    pub priority: Option<String>,
    #[serde(rename = "dueDate")]
    pub due_date: Option<String>,
    pub attachments: Option<Vec<Attachment>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtasks: Option<Vec<Subtask>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recurrence: Option<RecurrenceRule>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct UpdateTaskRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub completed: Option<bool>,
    #[serde(rename = "isPinned")]
    pub is_pinned: Option<bool>,
    pub priority: Option<String>,
    #[serde(rename = "dueDate")]
    pub due_date: Option<String>,
    #[serde(rename = "clearDueDate", default)]
    pub clear_due_date: bool,
    pub attachments: Option<Vec<Attachment>>,
    #[serde(default)]
    pub subtasks: Option<Vec<Subtask>>,
    #[serde(default, rename = "recurrence")]
    pub recurrence: Option<Option<RecurrenceRule>>,
    #[serde(rename = "clearRecurrence", default)]
    pub clear_recurrence: bool,
    #[serde(rename = "isRecurrenceChild")]
    pub is_recurrence_child: Option<bool>,
    #[serde(rename = "parentTaskId", skip_serializing_if = "Option::is_none")]
    pub parent_task_id: Option<String>,
    #[serde(rename = "recurrenceChildCreated")]
    pub recurrence_child_created: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TaskStats {
    pub total: usize,
    pub completed: usize,
    pub pending: usize,
    pub overdue: usize,
    pub today: usize,
    #[serde(rename = "highPriority")]
    pub high_priority: usize,
    #[serde(rename = "mediumPriority")]
    pub medium_priority: usize,
    #[serde(rename = "lowPriority")]
    pub low_priority: usize,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ApiResponse<T> {
    pub success: bool,
    pub data: Option<T>,
    pub error: Option<String>,
}

impl<T> ApiResponse<T> {
    pub fn success(data: T) -> Self {
        Self {
            success: true,
            data: Some(data),
            error: None,
        }
    }

    pub fn error(message: String) -> Self {
        Self {
            success: false,
            data: None,
            error: Some(message),
        }
    }
}

#[cfg(test)]
mod interface_settings_tests {
    use super::*;

    #[test]
    fn glass_preset_identity_survives_native_settings_round_trip() {
        assert_eq!(LiquidGlassSettings::default().preset.as_deref(), Some("standard"));
        let value = serde_json::json!({
            "enabled": true, "preset": "extreme", "blur": 4, "refraction": 0,
            "dispersion": true, "strength": 0.0, "rimWidth": 0.5, "magnify": 0.07
        });
        let loaded: LiquidGlassSettings = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(loaded).unwrap(), value);
    }

    #[test]
    fn glass_optical_parameters_survive_native_round_trip_and_legacy_values_remain_migratable() {
        let old: LiquidGlassSettings = serde_json::from_value(serde_json::json!({
            "enabled": true, "blur": 6, "refraction": 84, "dispersion": true
        })).unwrap();
        assert!(old.strength.is_none());
        let legacy = serde_json::to_value(old).unwrap();
        assert!(legacy.get("strength").is_none());
        assert_eq!(legacy["refraction"], 84);
        let value = serde_json::json!({
            "enabled": true, "blur": 6, "refraction": 42, "dispersion": true,
            "strength": 32.5, "rimWidth": 0.73, "magnify": 0.62
        });
        let loaded: LiquidGlassSettings = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(loaded).unwrap(), value);
    }

    #[test]
    fn old_settings_default_to_normal_text_and_enabled_motion() {
        let mut value = serde_json::to_value(Settings::default()).unwrap();
        value.as_object_mut().unwrap().remove("fontScale");
        value.as_object_mut().unwrap().remove("animationsEnabled");
        value.as_object_mut().unwrap().remove("floatingBallAnimationEnabled");
        let settings: Settings = serde_json::from_value(value).unwrap();
        assert_eq!(settings.font_scale, 100);
        assert!(settings.animations_enabled);
        assert!(settings.floating_ball_animation_enabled);
    }

    #[test]
    fn interface_preferences_survive_the_native_settings_round_trip() {
        let settings = Settings {
            font_scale: 130,
            animations_enabled: false,
            floating_ball_animation_enabled: false,
            window_shadow_enabled: Some(false),
            ..Settings::default()
        };
        let saved = serde_json::to_value(settings).unwrap();
        assert_eq!(saved["fontScale"], 130);
        assert_eq!(saved["animationsEnabled"], false);
        assert_eq!(saved["floatingBallAnimationEnabled"], false);
        assert_eq!(saved["windowShadowEnabled"], false);
        let loaded: Settings = serde_json::from_value(saved).unwrap();
        assert_eq!(loaded.font_scale, 130);
        assert!(!loaded.animations_enabled);
        assert!(!loaded.floating_ball_animation_enabled);
        assert_eq!(loaded.window_shadow_enabled, Some(false));
    }

    #[test]
    fn legacy_transparent_fields_are_ignored_and_usage_tracking_defaults_to_enabled() {
        let mut legacy = serde_json::to_value(Settings::default()).unwrap();
        let obj = legacy.as_object_mut().unwrap();
        obj.remove("usageTrackingEnabled");
        obj.insert("transparentEnabled".to_string(), serde_json::json!(true));
        obj.insert("transparentLevel".to_string(), serde_json::json!(55));

        let loaded: Settings = serde_json::from_value(legacy).unwrap();
        assert!(loaded.usage_tracking_enabled);

        let saved = serde_json::to_value(loaded).unwrap();
        assert!(saved.get("transparentEnabled").is_none());
        assert!(saved.get("transparentLevel").is_none());
        assert_eq!(saved["usageTrackingEnabled"], true);
    }

    #[test]
    fn usage_tracking_preference_survives_round_trip() {
        let settings = Settings {
            usage_tracking_enabled: false,
            ..Settings::default()
        };
        let saved = serde_json::to_value(settings).unwrap();
        assert_eq!(saved["usageTrackingEnabled"], false);
        let loaded: Settings = serde_json::from_value(saved).unwrap();
        assert!(!loaded.usage_tracking_enabled);
    }
}

#[cfg(test)]
mod zen_mode_tests {
    use super::*;

    #[test]
    fn legacy_settings_load_without_enabling_zen_mode() {
        let mut legacy = serde_json::to_value(Settings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("zenMode");
        let settings: Settings = serde_json::from_value(legacy).unwrap();
        assert!(!settings.zen_mode.enabled);
        assert_eq!(settings.zen_mode.background_opacity, 65);
    }

    #[test]
    fn zen_mode_colors_and_transparency_survive_round_trip() {
        let mut value = serde_json::to_value(Settings::default()).unwrap();
        value["zenMode"] = serde_json::json!({
            "enabled": true, "active": true, "fontSize": 24, "textColor": "#aabbcc", "rowColor": "#112233",
            "backgroundColor": "#224466", "backgroundOpacity": 0, "rowOpacity": 100,
        });
        let settings: Settings = serde_json::from_value(value.clone()).unwrap();
        let saved = serde_json::to_value(settings).unwrap();
        assert_eq!(saved["zenMode"], value["zenMode"]);
    }

    #[test]
    fn previous_settings_name_migrates_to_zen_without_losing_colors() {
        let mut value = serde_json::to_value(Settings::default()).unwrap();
        value.as_object_mut().unwrap().remove("zenMode");
        value["minimalMode"] = serde_json::json!({ "enabled": true, "textColor": "#abcdef" });
        let settings: Settings = serde_json::from_value(value).unwrap();
        assert_eq!(settings.zen_mode.text_color, "#abcdef");
        assert_eq!(settings.zen_mode.font_size, 15);
        assert!(!settings.zen_mode.active);
        let saved = serde_json::to_value(settings).unwrap();
        assert!(saved.get("minimalMode").is_none());
        assert!(saved["zenMode"]["enabled"].as_bool().unwrap());
    }
}

#[cfg(test)]
mod accent_settings_tests {
    use super::Settings;
    #[test]
    fn optional_accent_round_trips_and_old_settings_keep_the_default() {
        let old = serde_json::to_value(Settings::default()).unwrap();
        assert!(old.get("accentColor").is_none());
        let restored: Settings = serde_json::from_value(old).unwrap();
        assert_eq!(restored.accent_color, None);
        let settings = Settings { accent_color: Some("#8b5cf6".into()), ..Settings::default() };
        let json = serde_json::to_value(settings).unwrap();
        assert_eq!(json["accentColor"], "#8b5cf6");
        let restored: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(restored.accent_color.as_deref(), Some("#8b5cf6"));
    }
}

#[cfg(test)]
mod font_config_settings_tests {
    use super::{FontConfig, Settings};

    #[test]
    fn legacy_settings_without_font_config_deserialize_cleanly() {
        let mut legacy = serde_json::to_value(Settings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("fontConfig");

        let loaded: Settings = serde_json::from_value(legacy).unwrap();
        assert!(loaded.font_config.is_none());

        let saved = serde_json::to_value(loaded).unwrap();
        assert!(saved.get("fontConfig").is_none());
    }

    #[test]
    fn migrates_legacy_scene_fonts_and_preserves_conflicting_choices() {
        let scenes = serde_json::json!({
            "ui": { "zh": "lxgw-wenkai", "en": "system" },
            "task": { "zh": "heiti", "en": "lora" },
            "zen": { "zh": "kaiti", "en": "inter" },
            "numeric": { "zh": "rounded", "en": "jetbrains-mono" }
        });
        let mut value = serde_json::to_value(Settings::default()).unwrap();
        value["fontConfig"] = scenes.clone();
        let settings: Settings = serde_json::from_value(value).unwrap();
        let saved = serde_json::to_value(settings).unwrap();

        assert_eq!(
            saved["fontConfig"],
            serde_json::json!({
                "zh": "lxgw-wenkai",
                "en": "lora",
                "numeric": "jetbrains-mono",
                "legacyScenes": scenes
            })
        );
        let restored: Settings = serde_json::from_value(saved.clone()).unwrap();
        assert_eq!(serde_json::to_value(restored).unwrap(), saved);
    }

    #[test]
    fn handles_partial_configs_and_honors_explicit_system_fonts() {
        let config: FontConfig = serde_json::from_value(serde_json::json!({
            "zh": "system",
            "ui": null,
            "zen": { "zh": "kaiti", "en": "lora" },
            "numeric": { "en": "unknown" }
        })).unwrap();

        assert_eq!(config.zh, "system");
        assert_eq!(config.en, "lora");
        assert_eq!(config.numeric, "system");

        let numeric_only: FontConfig = serde_json::from_value(serde_json::json!({
            "numeric": { "zh": "kaiti", "en": "jetbrains-mono" }
        })).unwrap();
        assert_eq!(numeric_only.zh, "system");
        assert_eq!(numeric_only.en, "system");
        assert_eq!(numeric_only.numeric, "jetbrains-mono");
    }
}
