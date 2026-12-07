use crate::models::{Priority, Settings, Task, TaskStats};
use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, TimeZone};
use serde_json;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

pub fn replace_file_atomically(src: &Path, dst: &Path) -> std::io::Result<()> {
    #[cfg(not(windows))]
    {
        fs::rename(src, dst)
    }
    #[cfg(windows)]
    {
        let mut last_err = None;
        for attempt in 0..4 {
            if dst.exists() {
                let _ = fs::remove_file(dst);
            }
            match fs::rename(src, dst) {
                Ok(()) => return Ok(()),
                Err(err)
                    if err.kind() == std::io::ErrorKind::PermissionDenied && attempt < 3 =>
                {
                    last_err = Some(err);
                    std::thread::sleep(std::time::Duration::from_millis(15));
                }
                Err(err) => return Err(err),
            }
        }
        Err(last_err.unwrap_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::Other, "atomic replace failed")
        }))
    }
}

pub fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)?;
        }
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("data");
    let tmp_path = path.with_file_name(format!(".{}.{}.tmp", file_name, uuid::Uuid::new_v4()));
    {
        let mut file = fs::File::create(&tmp_path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
    }
    if let Err(err) = replace_file_atomically(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err.into());
    }
    Ok(())
}

pub struct Storage {
    data_dir: PathBuf,
}

impl Storage {
    #[cfg(not(feature = "app-store"))]
    pub fn new() -> Result<Self, Box<dyn std::error::Error>> {
        // 首先尝试从 settings.json 读取 data_dir
        let default_dir = Self::get_default_data_dir()?;
        let settings_path = default_dir.join("settings.json");

        let data_dir = if settings_path.exists() {
            if let Ok(content) = fs::read_to_string(&settings_path) {
                if let Ok(settings) = serde_json::from_str::<Settings>(&content) {
                    if let Some(data_dir) = settings.data_dir {
                        println!("[Storage] 从 settings 读取 data_dir: {}", data_dir);
                        PathBuf::from(data_dir)
                    } else {
                        default_dir
                    }
                } else {
                    default_dir
                }
            } else {
                default_dir
            }
        } else {
            default_dir
        };

        println!("[Storage] 最终使用 data_dir: {}", data_dir.display());

        // 确保数据目录存在
        if !data_dir.exists() {
            fs::create_dir_all(&data_dir)?;
        }

        Ok(Self { data_dir })
    }

    #[cfg(any(feature = "app-store", test))]
    pub fn new_in_container(root: PathBuf) -> Result<Self, Box<dyn std::error::Error>> {
        let data_dir = root.join("SemiDoneData");
        fs::create_dir_all(&data_dir)?;
        Ok(Self { data_dir })
    }

    fn get_default_data_dir() -> Result<PathBuf, Box<dyn std::error::Error>> {
        // 使用 APPDATA 路径（用户配置目录）
        let app_data = dirs::data_dir().ok_or("无法获取 APPDATA 目录")?;

        Ok(app_data.join("SemiDone").join("SemiDoneData"))
    }

    fn get_bootstrap_settings_file() -> Result<PathBuf, Box<dyn std::error::Error>> {
        Ok(Self::get_default_data_dir()?.join("settings.json"))
    }

    pub fn get_data_dir_path(&self) -> String {
        self.data_dir.to_string_lossy().to_string()
    }

    pub fn data_dir_pathbuf(&self) -> PathBuf {
        self.data_dir.clone()
    }

    pub fn resolve_attachment_path(
        &self,
        relative: &str,
    ) -> Result<PathBuf, Box<dyn std::error::Error>> {
        self.resolve_attachment(relative)
    }

    pub fn set_data_dir(&mut self, path: PathBuf) -> Result<(), Box<dyn std::error::Error>> {
        if cfg!(feature = "app-store") {
            return Err("商店版不能更改数据目录".into());
        }
        if !path.exists() {
            fs::create_dir_all(&path)?;
        }
        self.data_dir = path;
        // 确保附件目录也存在
        self.ensure_attachments_dir()?;
        Ok(())
    }

    fn get_tasks_file(&self) -> PathBuf {
        self.data_dir.join("tasks.json")
    }

    fn get_usage_file(&self) -> PathBuf {
        self.data_dir.join("usage.json")
    }

    pub fn get_settings_file(&self) -> PathBuf {
        self.data_dir.join("settings.json")
    }

    pub fn get_attachments_dir(&self) -> PathBuf {
        self.data_dir.join("attachments")
    }

    pub fn ensure_attachments_dir(&self) -> Result<(), Box<dyn std::error::Error>> {
        let attachments_dir = self.get_attachments_dir();
        if !attachments_dir.exists() {
            fs::create_dir_all(&attachments_dir)?;
        }
        Ok(())
    }

    // ==================== 附件存储方法 ====================

    pub fn save_attachment(
        &self,
        task_id: &str,
        attachment_id: &str,
        file_name: &str,
        file_data: &str, // Base64 encoded
    ) -> Result<String, Box<dyn std::error::Error>> {
        validate_component(task_id)?;
        validate_component(attachment_id)?;
        self.ensure_attachments_dir()?;

        // 创建任务附件目录: {attachments}/{task_id}/
        let task_attachments_dir = self.get_attachments_dir().join(task_id);
        if !task_attachments_dir.exists() {
            fs::create_dir_all(&task_attachments_dir)?;
        }
        self.check_attachment_scope(&task_attachments_dir)?;

        // 解码 Base64 数据
        use base64::{engine::general_purpose, Engine as _};
        let decoded_data = general_purpose::STANDARD.decode(file_data)?;

        // 确定文件扩展名
        let ext = std::path::Path::new(file_name)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("bin");
        let safe_file_name = format!("{}.{}", attachment_id, ext);
        let file_path = task_attachments_dir.join(&safe_file_name);

        self.check_attachment_scope(&file_path)?;
        // 写入文件
        fs::write(&file_path, decoded_data)?;

        // 返回相对于 attachments 目录的路径
        Ok(format!("{}/{}", task_id, safe_file_name))
    }

    pub fn get_attachment_path(
        &self,
        relative_path: &str,
    ) -> Result<PathBuf, Box<dyn std::error::Error>> {
        let full_path = self.resolve_attachment(relative_path)?;
        if !full_path.exists() {
            return Err(format!("附件不存在: {}", relative_path).into());
        }
        // 返回时将路径转换为正斜杠格式，确保跨平台一致
        Ok(PathBuf::from(
            full_path.to_string_lossy().replace('\\', "/"),
        ))
    }

    pub fn get_attachment_as_base64(
        &self,
        relative_path: &str,
    ) -> Result<String, Box<dyn std::error::Error>> {
        let full_path = self.resolve_attachment(relative_path)?;
        if !full_path.exists() {
            return Err(format!("附件不存在: {}", relative_path).into());
        }
        let data = fs::read(&full_path)?;
        use base64::{engine::general_purpose, Engine as _};
        Ok(general_purpose::STANDARD.encode(&data))
    }

    pub fn delete_attachment(&self, relative_path: &str) -> Result<(), Box<dyn std::error::Error>> {
        let full_path = self.resolve_attachment(relative_path)?;
        if full_path.exists() {
            fs::remove_file(&full_path)?;
        }
        Ok(())
    }

    pub fn delete_task_attachments(&self, task_id: &str) -> Result<(), Box<dyn std::error::Error>> {
        validate_component(task_id)?;
        let task_attachments_dir = self.get_attachments_dir().join(task_id);
        self.check_attachment_scope(&task_attachments_dir)?;
        if task_attachments_dir.exists() {
            fs::remove_dir_all(&task_attachments_dir)?;
        }
        Ok(())
    }

    fn resolve_attachment(&self, relative: &str) -> Result<PathBuf, Box<dyn std::error::Error>> {
        let normalized = relative.replace('\\', "/");
        let parts: Vec<_> = normalized.split('/').collect();
        if parts.len() != 2 {
            return Err("无效附件路径".into());
        }
        for part in &parts {
            validate_component(part)?;
        }
        let path = self.get_attachments_dir().join(normalized);
        self.check_attachment_scope(&path)?;
        Ok(path)
    }

    fn check_attachment_scope(
        &self,
        path: &std::path::Path,
    ) -> Result<(), Box<dyn std::error::Error>> {
        if path.exists()
            && !path
                .canonicalize()?
                .starts_with(self.get_attachments_dir().canonicalize()?)
        {
            return Err("附件路径超出存储目录".into());
        }
        Ok(())
    }

    // ==================== 任务存储方法 ====================

    pub fn load_tasks(&self) -> Result<Vec<Task>, Box<dyn std::error::Error>> {
        let file_path = self.get_tasks_file();

        if !file_path.exists() {
            return Ok(Vec::new());
        }

        let content = fs::read_to_string(file_path)?;
        let tasks: Vec<Task> = serde_json::from_str(&content)?;

        Ok(tasks)
    }

    pub fn save_tasks(&self, tasks: &[Task]) -> Result<(), Box<dyn std::error::Error>> {
        let file_path = self.get_tasks_file();
        let content = serde_json::to_string_pretty(tasks)?;
        atomic_write_bytes(&file_path, content.as_bytes())?;
        Ok(())
    }

    pub fn load_usage_data(&self) -> Result<Option<serde_json::Value>, Box<dyn std::error::Error>> {
        let file_path = self.get_usage_file();
        if !file_path.exists() {
            return Ok(None);
        }

        let content = fs::read_to_string(file_path)?;
        Ok(Some(serde_json::from_str(&content)?))
    }

    pub fn save_usage_data(
        &self,
        data: &serde_json::Value,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let content = serde_json::to_string_pretty(data)?;
        atomic_write_bytes(&self.get_usage_file(), content.as_bytes())?;
        Ok(())
    }

    pub fn save_pomodoro_state(
        &self,
        fallback: &serde_json::Value,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let pomodoro = fallback.get("pomodoro").ok_or("Missing Pomodoro state")?;
        let Some(mut existing) = self.load_usage_data()? else {
            return self.save_usage_data(fallback);
        };
        existing
            .as_object_mut()
            .ok_or("Invalid saved usage data")?
            .insert("pomodoro".into(), pomodoro.clone());
        self.save_usage_data(&existing)
    }

    pub fn clear_usage_data(&self) -> Result<(), Box<dyn std::error::Error>> {
        let file_path = self.get_usage_file();
        if file_path.exists() {
            fs::remove_file(file_path)?;
        }
        Ok(())
    }

    pub fn load_settings(&self) -> Result<Settings, Box<dyn std::error::Error>> {
        let file_path = self.get_settings_file();

        if !file_path.exists() {
            let default_settings = Settings::default();
            self.save_settings(&default_settings)?;
            return Ok(default_settings);
        }

        let content = fs::read_to_string(file_path)?;
        let mut settings: Settings = serde_json::from_str(&content)?;
        if cfg!(feature = "app-store") {
            settings.data_dir = None;
        }

        Ok(settings)
    }

    pub fn save_settings(&self, settings: &Settings) -> Result<(), Box<dyn std::error::Error>> {
        let file_path = self.get_settings_file();
        let mut settings = settings.clone();
        if cfg!(feature = "app-store") {
            settings.data_dir = None;
        }
        let content = serde_json::to_string_pretty(&settings)?;
        atomic_write_bytes(&file_path, content.as_bytes())?;
        self.sync_bootstrap_settings()?;
        Ok(())
    }

    pub fn sync_bootstrap_settings(&self) -> Result<(), Box<dyn std::error::Error>> {
        if cfg!(any(feature = "app-store", test)) {
            return Ok(());
        }
        let bootstrap_settings_file = Self::get_bootstrap_settings_file()?;

        if let Some(parent) = bootstrap_settings_file.parent() {
            fs::create_dir_all(parent)?;
        }

        let mut bootstrap_settings = if bootstrap_settings_file.exists() {
            match fs::read_to_string(&bootstrap_settings_file) {
                Ok(content) => serde_json::from_str::<Settings>(&content)
                    .unwrap_or_else(|_| Settings::default()),
                Err(_) => Settings::default(),
            }
        } else {
            Settings::default()
        };

        bootstrap_settings.data_dir = Some(self.data_dir.to_string_lossy().replace('\\', "/"));

        let content = serde_json::to_string_pretty(&bootstrap_settings)?;
        atomic_write_bytes(&bootstrap_settings_file, content.as_bytes())?;
        Ok(())
    }

    pub fn get_task_stats(&self, tasks: &[Task]) -> TaskStats {
        self.get_task_stats_at(tasks, Local::now())
    }

    pub(crate) fn get_task_stats_at(&self, tasks: &[Task], now: DateTime<Local>) -> TaskStats {
        let total = tasks.len();
        let completed = tasks.iter().filter(|t| t.completed).count();
        let pending = total - completed;

        let today = now.date_naive();
        let mut overdue = 0;
        let mut today_count = 0;

        for task in tasks {
            if task.completed {
                continue;
            }
            if let Some(due_local) = task.due_date.as_deref().and_then(parse_due_date_local) {
                if due_local < now {
                    overdue += 1;
                }
                if due_local.date_naive() == today {
                    today_count += 1;
                }
            }
        }

        let high_priority = tasks
            .iter()
            .filter(|t| matches!(t.priority, Priority::High))
            .count();
        let medium_priority = tasks
            .iter()
            .filter(|t| matches!(t.priority, Priority::Medium))
            .count();
        let low_priority = tasks
            .iter()
            .filter(|t| matches!(t.priority, Priority::Low))
            .count();

        TaskStats {
            total,
            completed,
            pending,
            overdue,
            today: today_count,
            high_priority,
            medium_priority,
            low_priority,
        }
    }

    pub fn add_task(&self, mut task: Task) -> Result<Task, Box<dyn std::error::Error>> {
        let mut tasks = self.load_tasks()?;
        task.update();
        tasks.push(task.clone());
        self.save_tasks(&tasks)?;
        Ok(task)
    }

    pub fn update_task(
        &self,
        id: &str,
        updates: &crate::models::UpdateTaskRequest,
    ) -> Result<Option<Task>, Box<dyn std::error::Error>> {
        let mut tasks = self.load_tasks()?;

        if let Some(task) = tasks.iter_mut().find(|t| t.id == id) {
            if let Some(title) = &updates.title {
                task.title = title.clone();
            }
            if let Some(description) = &updates.description {
                task.description = Some(description.clone());
            }
            if let Some(completed) = updates.completed {
                if completed && !task.completed {
                    task.completed_at = Some(chrono::Utc::now().to_rfc3339());
                } else if completed && task.completed_at.is_none() {
                    task.completed_at = Some(task.updated_at.clone());
                } else if !completed {
                    task.completed_at = None;
                }
                task.completed = completed;
            } else if task.completed && task.completed_at.is_none() {
                task.completed_at = Some(task.updated_at.clone());
            }
            if let Some(is_pinned) = updates.is_pinned {
                task.is_pinned = is_pinned;
            }
            if let Some(priority_str) = &updates.priority {
                task.priority = Priority::from_string(priority_str);
            }
            if updates.clear_due_date {
                task.due_date = None;
            } else if let Some(due_date) = &updates.due_date {
                task.due_date = Some(due_date.clone());
            }
            if let Some(attachments) = &updates.attachments {
                task.attachments = Some(attachments.clone());
            }
            if let Some(subtasks) = &updates.subtasks {
                task.subtasks = crate::models::normalize_subtasks(subtasks);
            }
            if updates.clear_recurrence {
                task.recurrence = None;
            } else if let Some(recurrence) = &updates.recurrence {
                task.recurrence = recurrence.clone();
            }
            if let Some(is_recurrence_child) = updates.is_recurrence_child {
                task.is_recurrence_child = is_recurrence_child;
            }
            if let Some(parent_id) = &updates.parent_task_id {
                task.parent_task_id = Some(parent_id.clone());
            }
            if let Some(recurrence_child_created) = updates.recurrence_child_created {
                task.recurrence_child_created = recurrence_child_created;
            }

            task.update();
            let updated_task = task.clone();
            self.save_tasks(&tasks)?;
            Ok(Some(updated_task))
        } else {
            Ok(None)
        }
    }

    pub fn delete_task(&self, id: &str) -> Result<bool, Box<dyn std::error::Error>> {
        // 先删除该任务的所有附件
        let _ = self.delete_task_attachments(id);

        let mut tasks = self.load_tasks()?;
        let initial_len = tasks.len();
        tasks.retain(|t| t.id != id);

        if tasks.len() < initial_len {
            self.save_tasks(&tasks)?;
            Ok(true)
        } else {
            Ok(false)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Storage;
    use crate::models::{Task, UpdateTaskRequest};
    use serde_json::json;

    #[test]
    fn usage_data_round_trip_uses_the_active_data_directory() {
        let data_dir =
            std::env::temp_dir().join(format!("semidone-usage-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&data_dir).expect("create test data directory");
        let storage = Storage {
            data_dir: data_dir.clone(),
        };
        let usage_data = json!({
            "schemaVersion": 1,
            "usageRecords": [],
            "weeklyUsage": { "2026/7/16": 42 },
            "monthlyUsage": { "2026/7/16": 42 },
            "dailyStartDate": "2026/7/16",
            "dailyStartTime": 12345,
            "pomodoro": { "isActive": false, "timeLeft": 1500 }
        });

        storage
            .save_usage_data(&usage_data)
            .expect("save usage data");
        let loaded = storage.load_usage_data().expect("load usage data");

        assert_eq!(loaded, Some(usage_data.clone()));

        let pomodoro = json!({ "isActive": true, "timeLeft": 1200 });
        storage
            .save_pomodoro_state(&json!({ "weeklyUsage": {}, "pomodoro": pomodoro }))
            .expect("save only the Pomodoro state");
        let mut expected = usage_data;
        expected["pomodoro"] = pomodoro;
        assert_eq!(storage.load_usage_data().unwrap(), Some(expected));
        std::fs::remove_dir_all(data_dir).expect("remove test data directory");
    }

    #[test]
    fn task_completion_timestamp_survives_later_edits_and_clears_when_reopened() {
        let data_dir =
            std::env::temp_dir().join(format!("semidone-task-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&data_dir).expect("create test data directory");
        let storage = Storage {
            data_dir: data_dir.clone(),
        };
        let task = storage
            .add_task(Task::new(
                "测试任务".into(),
                None,
                None,
                None,
                None,
                None,
                false,
                None,
            ))
            .expect("create task");

        let complete: UpdateTaskRequest = serde_json::from_value(json!({ "completed": true }))
            .expect("deserialize completion update");
        let completed = storage
            .update_task(&task.id, &complete)
            .expect("complete task")
            .expect("task should exist");
        let completed_at = completed
            .completed_at
            .clone()
            .expect("completedAt should be set");

        let edit: UpdateTaskRequest = serde_json::from_value(json!({ "title": "完成后编辑" }))
            .expect("deserialize title update");
        let edited = storage
            .update_task(&task.id, &edit)
            .expect("edit task")
            .expect("task should exist");
        assert_eq!(edited.completed_at.as_deref(), Some(completed_at.as_str()));

        let reopen: UpdateTaskRequest = serde_json::from_value(json!({ "completed": false }))
            .expect("deserialize reopen update");
        let reopened = storage
            .update_task(&task.id, &reopen)
            .expect("reopen task")
            .expect("task should exist");
        assert!(reopened.completed_at.is_none());

        std::fs::remove_dir_all(data_dir).expect("remove test data directory");
    }

    #[test]
    fn task_pin_state_round_trip_survives_reload() {
        let data_dir =
            std::env::temp_dir().join(format!("semidone-pin-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&data_dir).expect("create test data directory");
        let storage = Storage {
            data_dir: data_dir.clone(),
        };
        let mut original_task = Task::new(
            "长期关注事项".into(),
            None,
            None,
            None,
            None,
            None,
            true,
            Some("recurrence-parent".into()),
        );
        original_task.recurrence_child_created = true;
        let task = storage.add_task(original_task).expect("create task");

        let pin: UpdateTaskRequest =
            serde_json::from_value(json!({ "isPinned": true })).expect("deserialize pin update");
        storage.update_task(&task.id, &pin).expect("pin task");
        let reloaded = storage.load_tasks().expect("reload tasks");
        assert!(reloaded[0].is_pinned);
        assert!(reloaded[0].is_recurrence_child);
        assert!(reloaded[0].recurrence_child_created);

        let unpin: UpdateTaskRequest =
            serde_json::from_value(json!({ "isPinned": false })).expect("deserialize unpin update");
        let updated = storage
            .update_task(&task.id, &unpin)
            .expect("unpin task")
            .expect("task should exist");
        assert!(!updated.is_pinned);

        std::fs::remove_dir_all(data_dir).expect("remove test data directory");
    }

    #[test]
    fn task_due_date_edits_and_explicit_clear_survive_reload() {
        let data_dir =
            std::env::temp_dir().join(format!("semidone-due-date-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&data_dir).expect("create test data directory");
        let storage = Storage {
            data_dir: data_dir.clone(),
        };
        let task = storage
            .add_task(Task::new(
                "截止日期".into(),
                None,
                None,
                Some("2099-01-15T09:00".into()),
                None,
                None,
                false,
                None,
            ))
            .expect("create task");
        let edit: UpdateTaskRequest = serde_json::from_value(json!({ "title": "仅修改标题" }))
            .expect("deserialize legacy update without clearDueDate");
        let unchanged = storage.update_task(&task.id, &edit).unwrap().unwrap();
        assert_eq!(unchanged.due_date.as_deref(), Some("2099-01-15T09:00"));
        let date: UpdateTaskRequest =
            serde_json::from_value(json!({ "dueDate": "2099-01-16T17:25" })).unwrap();
        storage.update_task(&task.id, &date).unwrap();
        assert_eq!(
            storage.load_tasks().unwrap()[0].due_date.as_deref(),
            Some("2099-01-16T17:25")
        );
        let clear: UpdateTaskRequest =
            serde_json::from_value(json!({ "clearDueDate": true })).unwrap();
        storage.update_task(&task.id, &clear).unwrap();
        let reloaded = storage.load_tasks().unwrap();
        assert!(reloaded[0].due_date.is_none());
        assert_eq!(reloaded[0].title, "仅修改标题");
        std::fs::remove_dir_all(data_dir).expect("remove test data directory");
    }

    #[test]
    fn legacy_tasks_without_subtasks_deserialize_and_subtasks_crud_and_clear_survive_reload() {
        let data_dir =
            std::env::temp_dir().join(format!("semidone-subtasks-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&data_dir).expect("create test data directory");
        let storage = Storage {
            data_dir: data_dir.clone(),
        };

        // 1. Legacy tasks.json without subtasks key deserializes cleanly
        let legacy_json = json!([{
            "id": "legacy-1",
            "title": "旧版任务",
            "description": "无子任务字段",
            "completed": false,
            "priority": "medium",
            "createdAt": "2026-01-01T00:00:00Z",
            "updatedAt": "2026-01-01T00:00:00Z"
        }]);
        std::fs::write(
            storage.get_tasks_file(),
            serde_json::to_string_pretty(&legacy_json).unwrap(),
        )
        .unwrap();
        let loaded_legacy = storage.load_tasks().expect("load legacy tasks");
        assert_eq!(loaded_legacy.len(), 1);
        assert!(loaded_legacy[0].subtasks.is_none());

        // 2. Create task with subtasks: strips blank titles, trims text, normalizes sequential order
        let created_request: crate::models::CreateTaskRequest = serde_json::from_value(json!({
            "title": "带子任务的待办",
            "priority": "high",
            "subtasks": [
                { "id": "sub-1", "title": "  第一步  ", "completed": false, "order": 9 },
                { "id": "sub-blank", "title": "   ", "completed": false, "order": 10 },
                { "id": "sub-2", "title": "第二步", "completed": true, "order": 3 }
            ]
        }))
        .expect("deserialize create request");
        let created = storage
            .add_task(
                Task::new(
                    created_request.title,
                    created_request.description,
                    created_request.priority.as_deref().map(crate::models::Priority::from_string),
                    created_request.due_date,
                    created_request.attachments,
                    created_request.recurrence,
                    false,
                    None,
                )
                .with_subtasks(created_request.subtasks),
            )
            .expect("create task with subtasks");
        let created_subtasks = created.subtasks.as_ref().expect("subtasks should exist");
        assert_eq!(created_subtasks.len(), 2);
        assert_eq!(created_subtasks[0].id, "sub-1");
        assert_eq!(created_subtasks[0].title, "第一步");
        assert_eq!(created_subtasks[0].order, 0);
        assert!(!created_subtasks[0].completed);
        assert_eq!(created_subtasks[1].id, "sub-2");
        assert_eq!(created_subtasks[1].title, "第二步");
        assert_eq!(created_subtasks[1].order, 1);
        assert!(created_subtasks[1].completed);

        // 3. Omitting subtasks in UpdateTaskRequest preserves existing subtasks
        let title_only: UpdateTaskRequest =
            serde_json::from_value(json!({ "title": "仅修改标题保留子任务" })).unwrap();
        let kept = storage.update_task(&created.id, &title_only).unwrap().unwrap();
        assert_eq!(kept.subtasks.as_ref().map(Vec::len), Some(2));

        // 4. Updating subtasks persists reordered/updated items
        let updated_req: UpdateTaskRequest = serde_json::from_value(json!({
            "subtasks": [
                { "id": "sub-2", "title": "第二步（已提前）", "completed": true, "order": 5 },
                { "id": "sub-1", "title": "第一步", "completed": true, "order": 8 }
            ]
        }))
        .unwrap();
        let updated = storage.update_task(&created.id, &updated_req).unwrap().unwrap();
        let updated_subtasks = updated.subtasks.as_ref().unwrap();
        assert_eq!(updated_subtasks[0].id, "sub-2");
        assert_eq!(updated_subtasks[0].order, 0);
        assert_eq!(updated_subtasks[1].id, "sub-1");
        assert_eq!(updated_subtasks[1].order, 1);

        // 5. Export/import JSON round-trip preserves subtasks
        let exported_json = serde_json::to_string_pretty(&storage.load_tasks().unwrap()).unwrap();
        let mut imported_tasks: Vec<Task> = serde_json::from_str(&exported_json).unwrap();
        for item in &mut imported_tasks {
            if let Some(subtasks) = item.subtasks.as_deref() {
                item.subtasks = crate::models::normalize_subtasks(subtasks);
            }
        }
        storage.save_tasks(&imported_tasks).unwrap();
        let after_import = storage.load_tasks().unwrap();
        let imported_task = after_import.iter().find(|t| t.id == created.id).unwrap();
        assert_eq!(imported_task.subtasks.as_ref().unwrap().len(), 2);
        assert_eq!(imported_task.subtasks.as_ref().unwrap()[0].title, "第二步（已提前）");

        // 6. Passing explicit empty array clears subtasks and survives reload
        let clear_req: UpdateTaskRequest = serde_json::from_value(json!({ "subtasks": [] })).unwrap();
        let cleared = storage.update_task(&created.id, &clear_req).unwrap().unwrap();
        assert!(cleared.subtasks.is_none());
        let reloaded = storage.load_tasks().unwrap();
        let reloaded_task = reloaded.iter().find(|t| t.id == created.id).unwrap();
        assert!(reloaded_task.subtasks.is_none());

        std::fs::remove_dir_all(data_dir).expect("remove test data directory");
    }

    #[test]
    fn task_stats_counts_exact_local_overdue_and_due_today_without_panicking() {
        use chrono::{Duration, Local, NaiveDate, TimeZone};

        let storage = Storage {
            data_dir: std::env::temp_dir(),
        };
        let now_naive = NaiveDate::from_ymd_opt(2026, 12, 6)
            .unwrap()
            .and_hms_opt(14, 30, 0)
            .unwrap();
        let now = Local
            .from_local_datetime(&now_naive)
            .earliest()
            .expect("valid local datetime");

        let make_task = |title: &str, due: Option<&str>, completed: bool| {
            let mut t = Task::new(
                title.into(),
                None,
                None,
                due.map(|s| s.to_string()),
                None,
                None,
                false,
                None,
            );
            t.completed = completed;
            t
        };

        let rfc3339_earlier_today = (now - Duration::minutes(15)).to_rfc3339();
        let rfc3339_later_today = (now + Duration::minutes(45)).to_rfc3339();

        let tasks = vec![
            // Due earlier today -> BOTH today and overdue
            make_task("今日已过时", Some("2026-12-06T09:00"), false),
            // Due earlier today via RFC3339 -> BOTH today and overdue
            make_task("今日RFC3339已过时", Some(&rfc3339_earlier_today), false),
            // Due later today -> today ONLY
            make_task("今日未过时", Some("2026-12-06T18:00"), false),
            // Due later today via RFC3339 -> today ONLY
            make_task("今日RFC3339未过时", Some(&rfc3339_later_today), false),
            // Date-only today -> today ONLY (treated as 23:59:59.999)
            make_task("今日纯日期", Some("2026-12-06"), false),
            // Yesterday -> overdue ONLY
            make_task("昨日逾期", Some("2026-12-05T23:59"), false),
            // Tomorrow -> neither
            make_task("明日任务", Some("2026-12-07T08:00"), false),
            // Completed today / yesterday -> neither
            make_task("已完成今日", Some("2026-12-06T09:00"), true),
            make_task("已完成昨日", Some("2026-12-05T09:00"), true),
            // Short/malformed due dates must not panic
            make_task("短字符串", Some("bad"), false),
            make_task("空字符串", Some(""), false),
            make_task("中文短串", Some("明天"), false),
        ];

        let stats = storage.get_task_stats_at(&tasks, now);
        assert_eq!(stats.total, 12);
        assert_eq!(stats.completed, 2);
        assert_eq!(stats.pending, 10);
        // today: 09:00, rfc3339_earlier, 18:00, rfc3339_later, date-only => 5
        assert_eq!(stats.today, 5);
        // overdue: 09:00, rfc3339_earlier, yesterday => 3
        assert_eq!(stats.overdue, 3);
    }
}

fn parse_due_date_local(raw: &str) -> Option<DateTime<Local>> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return Some(dt.with_timezone(&Local));
    }

    const LOCAL_FORMATS: [&str; 6] = [
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%dT%H:%M",
        "%Y-%m-%d %H:%M:%S%.f",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
    ];
    for fmt in LOCAL_FORMATS {
        if let Ok(ndt) = NaiveDateTime::parse_from_str(trimmed, fmt) {
            return Local
                .from_local_datetime(&ndt)
                .earliest()
                .or_else(|| Local.from_local_datetime(&ndt).latest());
        }
    }

    if let Ok(date) = NaiveDate::parse_from_str(trimmed, "%Y-%m-%d") {
        let ndt = date.and_hms_milli_opt(23, 59, 59, 999)?;
        return Local
            .from_local_datetime(&ndt)
            .earliest()
            .or_else(|| Local.from_local_datetime(&ndt).latest());
    }

    None
}

fn validate_component(value: &str) -> Result<(), Box<dyn std::error::Error>> {
    if value.is_empty() || value == "." || value == ".." || value.contains(['/', '\\', ':', '\0']) {
        return Err("无效文件名称".into());
    }
    Ok(())
}

#[cfg(test)]
mod store_safety_tests {
    use super::*;
    fn container() -> (PathBuf, Storage) {
        let root = std::env::temp_dir().join(format!("semidone-store-{}", uuid::Uuid::new_v4()));
        let storage = Storage::new_in_container(root.clone()).unwrap();
        (root, storage)
    }
    #[test]
    fn corrupt_tasks_are_not_silently_replaced_by_new_tasks() {
        let (root, storage) = container();
        fs::write(storage.get_tasks_file(), "broken-json").unwrap();
        assert!(storage.load_tasks().is_err());
        assert_eq!(
            fs::read_to_string(storage.get_tasks_file()).unwrap(),
            "broken-json"
        );
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn attachments_reject_traversal_and_round_trip_valid_files() {
        let (root, storage) = container();
        assert!(storage
            .save_attachment("../escape", "id", "test.txt", "aGVsbG8=")
            .is_err());
        assert!(storage
            .save_attachment("task", "../escape", "test.txt", "aGVsbG8=")
            .is_err());
        let relative = storage
            .save_attachment("task", "file", "test.txt", "aGVsbG8=")
            .unwrap();
        assert_eq!(
            storage.get_attachment_as_base64(&relative).unwrap(),
            "aGVsbG8="
        );
        for path in [
            "../tasks.json",
            "/etc/passwd",
            "task/../../tasks.json",
            "task/..",
            "task\\..",
        ] {
            assert!(storage.get_attachment_as_base64(path).is_err(), "{path}");
            assert!(storage.delete_attachment(path).is_err(), "{path}");
        }
        assert!(storage.delete_task_attachments("..").is_err());
        storage.delete_attachment(&relative).unwrap();
        fs::remove_dir_all(root).unwrap();
    }
    #[cfg(unix)]
    #[test]
    fn attachments_reject_symlinks_outside_the_container() {
        let (root, storage) = container();
        storage.ensure_attachments_dir().unwrap();
        let outside = root.join("outside");
        fs::create_dir_all(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, storage.get_attachments_dir().join("task")).unwrap();
        assert!(storage
            .save_attachment("task", "file", "test.txt", "aGVsbG8=")
            .is_err());
        assert!(storage.delete_task_attachments("task").is_err());
        assert!(outside.exists());
        fs::remove_dir_all(root).unwrap();
    }
    #[cfg(feature = "app-store")]
    #[test]
    fn store_settings_cannot_redirect_storage() {
        let (root, mut storage) = container();
        let mut settings = Settings::default();
        settings.data_dir = Some("/outside".into());
        storage.save_settings(&settings).unwrap();
        let loaded = storage.load_settings().unwrap();
        assert!(loaded.data_dir.is_none());
        assert!(storage.set_data_dir(root.join("other")).is_err());
        let reopened = Storage::new_in_container(root.clone()).unwrap();
        assert_eq!(storage.get_data_dir_path(), reopened.get_data_dir_path());
        assert!(!root.join("other").exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn settings_file_defaults_legacy_language_and_round_trips_each_choice() {
        use crate::models::LanguageSetting;

        let (root, storage) = container();
        let settings_file = storage.get_settings_file();
        let mut legacy = serde_json::to_value(Settings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("language");
        fs::write(&settings_file, serde_json::to_vec(&legacy).unwrap()).unwrap();
        assert_eq!(
            storage.load_settings().unwrap().language,
            LanguageSetting::System
        );

        for (language, serialized) in [
            (LanguageSetting::System, "system"),
            (LanguageSetting::ZhCn, "zh-CN"),
            (LanguageSetting::EnUs, "en-US"),
        ] {
            storage
                .save_settings(&Settings {
                    language,
                    ..Settings::default()
                })
                .unwrap();
            let json: serde_json::Value =
                serde_json::from_slice(&fs::read(&settings_file).unwrap()).unwrap();
            assert_eq!(json["language"], serialized);
            assert_eq!(storage.load_settings().unwrap().language, language);
        }

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn settings_file_loads_legacy_json_and_round_trips_font_config_on_disk() {
        let (root, storage) = container();
        let settings_file = storage.get_settings_file();
        let mut legacy = serde_json::to_value(crate::models::Settings::default()).unwrap();
        fs::write(&settings_file, legacy.to_string()).unwrap();
        assert!(storage.load_settings().unwrap().font_config.is_none());

        let scenes = serde_json::json!({
            "ui": { "zh": "lxgw-wenkai", "en": "inter" },
            "task": { "zh": "heiti", "en": "lora" },
            "zen": { "zh": "kaiti", "en": "system-mono" },
            "numeric": { "zh": "rounded", "en": "jetbrains-mono" }
        });
        legacy["fontConfig"] = scenes.clone();
        fs::write(&settings_file, legacy.to_string()).unwrap();
        let migrated = storage.load_settings().expect("load legacy fontConfig");
        storage.save_settings(&migrated).unwrap();

        let saved: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&settings_file).unwrap()).unwrap();
        assert_eq!(saved["fontConfig"]["zh"], "lxgw-wenkai");
        assert_eq!(saved["fontConfig"]["en"], "inter");
        assert_eq!(saved["fontConfig"]["numeric"], "jetbrains-mono");
        assert_eq!(saved["fontConfig"]["legacyScenes"], scenes);
        assert_eq!(storage.load_settings().unwrap().font_config, migrated.font_config);

        fs::remove_dir_all(root).unwrap();
    }
}
