use crate::models::{Attachment, Subtask, Task};
use crate::sync::types::{
    now_unix_ms, parse_rfc3339_ms, Hlc, MissingAttachmentRef, SubtaskClock, SyncSnapshotPayload,
    SyncStateDoc, TaskSyncMeta, TaskTombstone, WireTaskBundle, MAX_ATTACHMENT_SYNC_BYTES,
    TOMBSTONE_TTL_DAYS,
};
use chrono::{DateTime, Duration, Utc};
use std::collections::{BTreeMap, BTreeSet};

pub const FIELD_TITLE: &str = "title";
pub const FIELD_DESCRIPTION: &str = "description";
pub const FIELD_COMPLETED: &str = "completed";
pub const FIELD_PRIORITY: &str = "priority";
pub const FIELD_DUE_DATE: &str = "dueDate";
pub const FIELD_IS_PINNED: &str = "isPinned";
pub const FIELD_ATTACHMENTS: &str = "attachments";
pub const FIELD_RECURRENCE: &str = "recurrence";

const ALL_FIELDS: &[&str] = &[
    FIELD_TITLE,
    FIELD_DESCRIPTION,
    FIELD_COMPLETED,
    FIELD_PRIORITY,
    FIELD_DUE_DATE,
    FIELD_IS_PINNED,
    FIELD_ATTACHMENTS,
    FIELD_RECURRENCE,
];

#[derive(Debug, Clone, Default)]
pub struct MergeOutcome {
    pub merged_tasks: Vec<Task>,
    pub updated_task_ids: Vec<String>,
    pub deleted_task_ids: Vec<String>,
    pub missing_attachments: Vec<MissingAttachmentRef>,
    pub skipped_large_attachments: Vec<String>,
    pub local_tasks_changed: bool,
    pub mode_changed: bool,
}

fn seed_clock_for_task(task: &Task, device_id: &str) -> Hlc {
    let ts = parse_rfc3339_ms(&task.updated_at)
        .or_else(|| parse_rfc3339_ms(&task.created_at))
        .unwrap_or_else(now_unix_ms);
    Hlc::from_timestamp(ts, device_id)
}

fn seed_clock_for_subtask(subtask: &Subtask, fallback: &Hlc, device_id: &str) -> Hlc {
    subtask
        .updated_at
        .as_deref()
        .and_then(parse_rfc3339_ms)
        .or_else(|| subtask.created_at.as_deref().and_then(parse_rfc3339_ms))
        .map(|ts| Hlc::from_timestamp(ts, device_id))
        .unwrap_or_else(|| fallback.clone())
}

pub fn normalize_attachment_path(path: &str) -> String {
    path.replace('\\', "/")
}

pub fn normalize_task_paths(task: &mut Task) {
    if let Some(attachments) = task.attachments.as_mut() {
        for att in attachments {
            if let Some(path) = att.path.as_mut() {
                *path = normalize_attachment_path(path);
            }
        }
    }
}

/// Backfill HLC metadata for pre-existing local tasks created before Sync was enabled.
pub fn ensure_local_metadata(tasks: &[Task], state: &mut SyncStateDoc, device_id: &str) {
    for task in tasks {
        let base_clock = seed_clock_for_task(task, device_id);
        let meta = state.task_meta.entry(task.id.clone()).or_default();
        for field in ALL_FIELDS {
            meta.field_clocks
                .entry((*field).to_string())
                .or_insert_with(|| base_clock.clone());
        }
        if let Some(subtasks) = task.subtasks.as_deref() {
            for sub in subtasks {
                meta.subtask_clocks
                    .entry(sub.id.clone())
                    .or_insert_with(|| SubtaskClock {
                        updated: seed_clock_for_subtask(sub, &base_clock, device_id),
                        deleted: None,
                    });
            }
        }
        for key in task.extra.keys() {
            meta.extra_clocks
                .entry(key.clone())
                .or_insert_with(|| base_clock.clone());
        }
        if base_clock.ts > state.hlc.ts {
            state.hlc.ts = base_clock.ts;
            if state.hlc.device_id.is_empty() {
                state.hlc.device_id = device_id.to_string();
            }
        }
    }

    // Prune orphaned metadata that belongs neither to an active task nor a tombstone.
    let active_ids: BTreeSet<&str> = tasks.iter().map(|t| t.id.as_str()).collect();
    state
        .task_meta
        .retain(|task_id, _| active_ids.contains(task_id.as_str()));
}

/// Record a local create/update mutation so field-level HLCs advance accurately.
pub fn record_local_task_upsert(
    old: Option<&Task>,
    new: &Task,
    state: &mut SyncStateDoc,
    device_id: &str,
) {
    let clock = state.hlc.tick(now_unix_ms(), device_id);
    // Resurrection/create removes any prior tombstone for this ID.
    state.tombstones.retain(|t| t.task_id != new.id);

    let meta = state.task_meta.entry(new.id.clone()).or_default();
    match old {
        None => {
            for field in ALL_FIELDS {
                meta.field_clocks.insert((*field).to_string(), clock.clone());
            }
            if let Some(subtasks) = new.subtasks.as_deref() {
                for sub in subtasks {
                    meta.subtask_clocks.insert(
                        sub.id.clone(),
                        SubtaskClock {
                            updated: clock.clone(),
                            deleted: None,
                        },
                    );
                }
            }
            for key in new.extra.keys() {
                meta.extra_clocks.insert(key.clone(), clock.clone());
            }
        }
        Some(prev) => {
            if prev.title != new.title {
                meta.field_clocks.insert(FIELD_TITLE.into(), clock.clone());
            }
            if prev.description != new.description {
                meta.field_clocks
                    .insert(FIELD_DESCRIPTION.into(), clock.clone());
            }
            if prev.completed != new.completed || prev.completed_at != new.completed_at {
                meta.field_clocks
                    .insert(FIELD_COMPLETED.into(), clock.clone());
            }
            if prev.priority != new.priority {
                meta.field_clocks
                    .insert(FIELD_PRIORITY.into(), clock.clone());
            }
            if prev.due_date != new.due_date {
                meta.field_clocks
                    .insert(FIELD_DUE_DATE.into(), clock.clone());
            }
            if prev.is_pinned != new.is_pinned {
                meta.field_clocks
                    .insert(FIELD_IS_PINNED.into(), clock.clone());
            }
            if prev.attachments != new.attachments {
                meta.field_clocks
                    .insert(FIELD_ATTACHMENTS.into(), clock.clone());
            }
            if prev.recurrence != new.recurrence
                || prev.is_recurrence_child != new.is_recurrence_child
                || prev.parent_task_id != new.parent_task_id
                || prev.recurrence_child_created != new.recurrence_child_created
            {
                meta.field_clocks
                    .insert(FIELD_RECURRENCE.into(), clock.clone());
            }

            let old_subs: BTreeMap<&str, &Subtask> = prev
                .subtasks
                .as_deref()
                .unwrap_or(&[])
                .iter()
                .map(|s| (s.id.as_str(), s))
                .collect();
            let new_subs: BTreeMap<&str, &Subtask> = new
                .subtasks
                .as_deref()
                .unwrap_or(&[])
                .iter()
                .map(|s| (s.id.as_str(), s))
                .collect();

            for (sub_id, new_sub) in &new_subs {
                let changed = old_subs.get(sub_id).map_or(true, |old_sub| *old_sub != *new_sub);
                if changed {
                    meta.subtask_clocks.insert(
                        (*sub_id).to_string(),
                        SubtaskClock {
                            updated: clock.clone(),
                            deleted: None,
                        },
                    );
                }
            }
            for old_id in old_subs.keys() {
                if !new_subs.contains_key(old_id) {
                    let entry = meta
                        .subtask_clocks
                        .entry((*old_id).to_string())
                        .or_default();
                    entry.deleted = Some(clock.clone());
                }
            }

            // Track unknown extension fields as well.
            for (k, v) in &new.extra {
                if prev.extra.get(k) != Some(v) {
                    meta.extra_clocks.insert(k.clone(), clock.clone());
                }
            }
            for k in prev.extra.keys() {
                if !new.extra.contains_key(k) {
                    meta.extra_clocks.insert(k.clone(), clock.clone());
                }
            }
        }
    }
}

/// Record a local delete mutation as a tombstone (kept for up to 7 days or until peer-acked).
pub fn record_local_task_delete(task_id: &str, state: &mut SyncStateDoc, device_id: &str) {
    let clock = state.hlc.tick(now_unix_ms(), device_id);
    state.task_meta.remove(task_id);
    let now_str = Utc::now().to_rfc3339();
    if let Some(existing) = state.tombstones.iter_mut().find(|t| t.task_id == task_id) {
        existing.deleted_at = now_str;
        existing.clock = clock;
        existing.acked_by.clear();
    } else {
        state.tombstones.push(TaskTombstone {
            task_id: task_id.to_string(),
            deleted_at: now_str,
            clock,
            acked_by: Vec::new(),
        });
    }
}

/// Garbage-collect tombstones older than 7 days or already acked by all trusted peers.
pub fn gc_tombstones(state: &mut SyncStateDoc, now: DateTime<Utc>) {
    let cutoff = now - Duration::days(TOMBSTONE_TTL_DAYS);
    let peer_ids: Vec<String> = state
        .trusted_peers
        .iter()
        .map(|p| p.device_id.clone())
        .collect();

    state.tombstones.retain(|tomb| {
        let parsed = DateTime::parse_from_rfc3339(&tomb.deleted_at)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or(now);
        if parsed < cutoff {
            return false;
        }
        if !peer_ids.is_empty() && peer_ids.iter().all(|id| tomb.acked_by.contains(id)) {
            return false;
        }
        true
    });
}

/// Mark current tombstones as acknowledged by `peer_device_id`, then GC.
pub fn mark_tombstones_acked(state: &mut SyncStateDoc, peer_device_id: &str, now: DateTime<Utc>) {
    for tomb in &mut state.tombstones {
        if !tomb.acked_by.iter().any(|id| id == peer_device_id) {
            tomb.acked_by.push(peer_device_id.to_string());
        }
    }
    gc_tombstones(state, now);
}

fn merge_subtasks(
    local_subs: Option<&[Subtask]>,
    local_meta: &TaskSyncMeta,
    remote_subs: Option<&[Subtask]>,
    remote_meta: &TaskSyncMeta,
) -> (Option<Vec<Subtask>>, BTreeMap<String, SubtaskClock>) {
    let local_map: BTreeMap<&str, &Subtask> = local_subs
        .unwrap_or(&[])
        .iter()
        .map(|s| (s.id.as_str(), s))
        .collect();
    let remote_map: BTreeMap<&str, &Subtask> = remote_subs
        .unwrap_or(&[])
        .iter()
        .map(|s| (s.id.as_str(), s))
        .collect();

    let mut all_ids: BTreeSet<String> = BTreeSet::new();
    for id in local_map.keys() {
        all_ids.insert((*id).to_string());
    }
    for id in remote_map.keys() {
        all_ids.insert((*id).to_string());
    }
    for id in local_meta.subtask_clocks.keys() {
        all_ids.insert(id.clone());
    }
    for id in remote_meta.subtask_clocks.keys() {
        all_ids.insert(id.clone());
    }

    let mut merged_list: Vec<Subtask> = Vec::new();
    let mut merged_clocks: BTreeMap<String, SubtaskClock> = BTreeMap::new();

    for id in all_ids {
        let l_sub = local_map.get(id.as_str()).copied();
        let r_sub = remote_map.get(id.as_str()).copied();
        let l_clk = local_meta
            .subtask_clocks
            .get(&id)
            .cloned()
            .unwrap_or_default();
        let r_clk = remote_meta
            .subtask_clocks
            .get(&id)
            .cloned()
            .unwrap_or_default();

        let best_deleted = match (&l_clk.deleted, &r_clk.deleted) {
            (Some(a), Some(b)) => Some(if a >= b { a.clone() } else { b.clone() }),
            (Some(a), None) => Some(a.clone()),
            (None, Some(b)) => Some(b.clone()),
            (None, None) => None,
        };

        let (winner_sub, best_updated) = match (l_sub, r_sub) {
            (Some(ls), Some(rs)) => {
                if r_clk.updated > l_clk.updated {
                    (Some(rs.clone()), r_clk.updated.clone())
                } else {
                    (Some(ls.clone()), l_clk.updated.clone())
                }
            }
            (Some(ls), None) => (Some(ls.clone()), l_clk.updated.clone()),
            (None, Some(rs)) => (Some(rs.clone()), r_clk.updated.clone()),
            (None, None) => (None, l_clk.updated.max(r_clk.updated)),
        };

        let is_deleted = best_deleted
            .as_ref()
            .is_some_and(|del_clk| del_clk >= &best_updated && !del_clk.is_zero());

        if !is_deleted {
            if let Some(sub) = winner_sub {
                merged_list.push(sub);
            }
        }
        merged_clocks.insert(
            id,
            SubtaskClock {
                updated: best_updated,
                deleted: if is_deleted { best_deleted } else { None },
            },
        );
    }

    merged_list.sort_by(|a, b| a.order.cmp(&b.order).then_with(|| a.id.cmp(&b.id)));
    for (idx, sub) in merged_list.iter_mut().enumerate() {
        sub.order = idx as i32;
    }

    let result = if merged_list.is_empty() {
        None
    } else {
        Some(merged_list)
    };
    (result, merged_clocks)
}

fn merge_two_tasks(
    local: &Task,
    local_meta: &TaskSyncMeta,
    remote: &Task,
    remote_meta: &TaskSyncMeta,
) -> (Task, TaskSyncMeta) {
    let mut merged = local.clone();
    let mut meta = TaskSyncMeta::default();

    macro_rules! pick_field {
        ($field_key:expr, $apply_remote:block) => {
            let lc = local_meta.field_clock($field_key);
            let rc = remote_meta.field_clock($field_key);
            if rc > lc {
                $apply_remote
                meta.field_clocks.insert($field_key.to_string(), rc);
            } else {
                meta.field_clocks.insert($field_key.to_string(), lc);
            }
        };
    }

    pick_field!(FIELD_TITLE, {
        merged.title = remote.title.clone();
    });
    pick_field!(FIELD_DESCRIPTION, {
        merged.description = remote.description.clone();
    });
    pick_field!(FIELD_COMPLETED, {
        merged.completed = remote.completed;
        merged.completed_at = remote.completed_at.clone();
    });
    pick_field!(FIELD_PRIORITY, {
        merged.priority = remote.priority.clone();
    });
    pick_field!(FIELD_DUE_DATE, {
        merged.due_date = remote.due_date.clone();
    });
    pick_field!(FIELD_IS_PINNED, {
        merged.is_pinned = remote.is_pinned;
    });
    pick_field!(FIELD_ATTACHMENTS, {
        merged.attachments = remote.attachments.clone();
    });
    pick_field!(FIELD_RECURRENCE, {
        merged.recurrence = remote.recurrence.clone();
        merged.is_recurrence_child = remote.is_recurrence_child;
        merged.parent_task_id = remote.parent_task_id.clone();
        merged.recurrence_child_created = remote.recurrence_child_created;
    });

    // Subtasks merged granularly by subtask.id
    let (merged_subs, sub_clocks) = merge_subtasks(
        local.subtasks.as_deref(),
        local_meta,
        remote.subtasks.as_deref(),
        remote_meta,
    );
    merged.subtasks = merged_subs;
    meta.subtask_clocks = sub_clocks;

    // Unknown forward-compatible extra fields preserved per key
    let mut all_extra_keys: BTreeSet<String> = BTreeSet::new();
    for k in local.extra.keys() {
        all_extra_keys.insert(k.clone());
    }
    for k in remote.extra.keys() {
        all_extra_keys.insert(k.clone());
    }
    for k in local_meta.extra_clocks.keys() {
        all_extra_keys.insert(k.clone());
    }
    for k in remote_meta.extra_clocks.keys() {
        all_extra_keys.insert(k.clone());
    }

    let mut merged_extra = BTreeMap::new();
    let local_fallback = local_meta.max_clock();
    let remote_fallback = remote_meta.max_clock();
    for key in all_extra_keys {
        let lc = local_meta
            .extra_clocks
            .get(&key)
            .cloned()
            .unwrap_or_else(|| {
                if local.extra.contains_key(&key) {
                    local_fallback.clone()
                } else {
                    Hlc::zero()
                }
            });
        let rc = remote_meta
            .extra_clocks
            .get(&key)
            .cloned()
            .unwrap_or_else(|| {
                if remote.extra.contains_key(&key) {
                    remote_fallback.clone()
                } else {
                    Hlc::zero()
                }
            });
        if rc > lc {
            if let Some(val) = remote.extra.get(&key) {
                merged_extra.insert(key.clone(), val.clone());
            }
            meta.extra_clocks.insert(key, rc);
        } else {
            if let Some(val) = local.extra.get(&key) {
                merged_extra.insert(key.clone(), val.clone());
            }
            meta.extra_clocks.insert(key, lc);
        }
    }
    merged.extra = merged_extra;

    // Preserve earliest created_at and latest updated_at
    if parse_rfc3339_ms(&remote.created_at) < parse_rfc3339_ms(&local.created_at) {
        merged.created_at = remote.created_at.clone();
    }
    if parse_rfc3339_ms(&remote.updated_at) > parse_rfc3339_ms(&local.updated_at) {
        merged.updated_at = remote.updated_at.clone();
    }

    normalize_task_paths(&mut merged);
    (merged, meta)
}

fn collect_missing_attachments(
    task: &Task,
    remote_hashes: &BTreeMap<String, String>,
    local_hash_fn: &impl Fn(&str) -> Option<String>,
    missing: &mut Vec<MissingAttachmentRef>,
    skipped_large: &mut Vec<String>,
) {
    let Some(attachments) = task.attachments.as_deref() else {
        return;
    };
    for att in attachments {
        let Some(raw_path) = att.path.as_deref() else {
            continue;
        };
        let norm_path = normalize_attachment_path(raw_path);
        let Some(expected_sha) = remote_hashes.get(&norm_path) else {
            continue;
        };
        if local_hash_fn(&norm_path).as_deref() == Some(expected_sha.as_str()) {
            continue;
        }
        if att.size > MAX_ATTACHMENT_SYNC_BYTES {
            skipped_large.push(att.name.clone());
            continue;
        }
        missing.push(MissingAttachmentRef {
            task_id: task.id.clone(),
            attachment_id: att.id.clone(),
            relative_path: norm_path,
            expected_sha256: expected_sha.clone(),
            size: att.size,
            name: att.name.clone(),
        });
    }
}

/// Merge a remote snapshot into local tasks & sync metadata.
/// `local_hash_fn` returns `Some(sha256_hex)` if the attachment file exists locally.
pub fn merge_remote_snapshot<F>(
    local_tasks: &[Task],
    local_state: &mut SyncStateDoc,
    remote: &SyncSnapshotPayload,
    peer_device_id: &str,
    local_device_id: &str,
    local_hash_fn: F,
) -> MergeOutcome
where
    F: Fn(&str) -> Option<String>,
{
    ensure_local_metadata(local_tasks, local_state, local_device_id);
    local_state
        .hlc
        .receive(&remote.hlc, now_unix_ms(), local_device_id);

    let mut outcome = MergeOutcome::default();

    // Shared sync mode resolution by HLC
    if remote.mode_updated_at > local_state.mode_updated_at {
        if local_state.mode != remote.mode {
            outcome.mode_changed = true;
        }
        local_state.mode = remote.mode;
        local_state.mode_updated_at = remote.mode_updated_at.clone();
    }

    let local_task_map: BTreeMap<&str, &Task> =
        local_tasks.iter().map(|t| (t.id.as_str(), t)).collect();
    let remote_bundle_map: BTreeMap<&str, &WireTaskBundle> = remote
        .tasks
        .iter()
        .map(|b| (b.task.id.as_str(), b))
        .collect();

    let local_tomb_map: BTreeMap<&str, &TaskTombstone> = local_state
        .tombstones
        .iter()
        .map(|t| (t.task_id.as_str(), t))
        .collect();
    let remote_tomb_map: BTreeMap<&str, &TaskTombstone> = remote
        .tombstones
        .iter()
        .map(|t| (t.task_id.as_str(), t))
        .collect();

    let mut all_ids: BTreeSet<String> = BTreeSet::new();
    for id in local_task_map.keys() {
        all_ids.insert((*id).to_string());
    }
    for id in remote_bundle_map.keys() {
        all_ids.insert((*id).to_string());
    }
    for id in local_tomb_map.keys() {
        all_ids.insert((*id).to_string());
    }
    for id in remote_tomb_map.keys() {
        all_ids.insert((*id).to_string());
    }

    let mut next_tasks: Vec<Task> = Vec::new();
    let mut next_meta: BTreeMap<String, TaskSyncMeta> = BTreeMap::new();
    let mut next_tombstones: Vec<TaskTombstone> = Vec::new();

    for task_id in all_ids {
        let local_task = local_task_map.get(task_id.as_str()).copied();
        let remote_bundle = remote_bundle_map.get(task_id.as_str()).copied();
        let local_tomb = local_tomb_map.get(task_id.as_str()).copied();
        let remote_tomb = remote_tomb_map.get(task_id.as_str()).copied();

        let best_tomb: Option<TaskTombstone> = match (local_tomb, remote_tomb) {
            (Some(lt), Some(rt)) => {
                let mut winner = if rt.clock > lt.clock {
                    rt.clone()
                } else {
                    lt.clone()
                };
                // Merge acked_by sets + include peer since peer sent/received it
                for ack in lt.acked_by.iter().chain(rt.acked_by.iter()) {
                    if !winner.acked_by.contains(ack) {
                        winner.acked_by.push(ack.clone());
                    }
                }
                if !winner.acked_by.iter().any(|id| id == peer_device_id) {
                    winner.acked_by.push(peer_device_id.to_string());
                }
                Some(winner)
            }
            (Some(lt), None) => {
                let mut t = lt.clone();
                if !t.acked_by.iter().any(|id| id == peer_device_id) {
                    t.acked_by.push(peer_device_id.to_string());
                }
                Some(t)
            }
            (None, Some(rt)) => {
                let mut t = rt.clone();
                if !t.acked_by.iter().any(|id| id == peer_device_id) {
                    t.acked_by.push(peer_device_id.to_string());
                }
                Some(t)
            }
            (None, None) => None,
        };

        let local_meta = local_state
            .task_meta
            .get(&task_id)
            .cloned()
            .unwrap_or_default();

        let candidate: Option<(Task, TaskSyncMeta, Option<&BTreeMap<String, String>>)> =
            match (local_task, remote_bundle) {
                (Some(lt), Some(rb)) => {
                    let (merged, meta) = merge_two_tasks(lt, &local_meta, &rb.task, &rb.meta);
                    Some((merged, meta, Some(&rb.attachment_hashes)))
                }
                (Some(lt), None) => {
                    let mut t = lt.clone();
                    normalize_task_paths(&mut t);
                    Some((t, local_meta, None))
                }
                (None, Some(rb)) => {
                    let mut t = rb.task.clone();
                    normalize_task_paths(&mut t);
                    Some((t, rb.meta.clone(), Some(&rb.attachment_hashes)))
                }
                (None, None) => None,
            };

        match (candidate, best_tomb) {
            (Some((task, meta, remote_hashes)), Some(tomb)) => {
                if tomb.clock >= meta.max_clock() && !tomb.clock.is_zero() {
                    // Deletion wins
                    if local_task.is_some() {
                        outcome.deleted_task_ids.push(task_id.clone());
                        outcome.local_tasks_changed = true;
                    }
                    next_tombstones.push(tomb);
                } else {
                    // Task edit is strictly newer than tombstone -> task survives
                    if local_task.map_or(true, |lt| lt != &task) {
                        outcome.updated_task_ids.push(task_id.clone());
                        outcome.local_tasks_changed = true;
                    }
                    if let Some(hashes) = remote_hashes {
                        collect_missing_attachments(
                            &task,
                            hashes,
                            &local_hash_fn,
                            &mut outcome.missing_attachments,
                            &mut outcome.skipped_large_attachments,
                        );
                    }
                    next_tasks.push(task);
                    next_meta.insert(task_id, meta);
                }
            }
            (Some((task, meta, remote_hashes)), None) => {
                if local_task.map_or(true, |lt| lt != &task) {
                    outcome.updated_task_ids.push(task_id.clone());
                    outcome.local_tasks_changed = true;
                }
                if let Some(hashes) = remote_hashes {
                    collect_missing_attachments(
                        &task,
                        hashes,
                        &local_hash_fn,
                        &mut outcome.missing_attachments,
                        &mut outcome.skipped_large_attachments,
                    );
                }
                next_tasks.push(task);
                next_meta.insert(task_id, meta);
            }
            (None, Some(tomb)) => {
                next_tombstones.push(tomb);
            }
            (None, None) => {}
        }
    }

    // Keep stable creation order (newest created or preserve local relative ordering cleanly)
    next_tasks.sort_by(|a, b| a.created_at.cmp(&b.created_at).then_with(|| a.id.cmp(&b.id)));

    local_state.task_meta = next_meta;
    local_state.tombstones = next_tombstones;
    gc_tombstones(local_state, Utc::now());

    outcome.merged_tasks = next_tasks;
    outcome
}

pub fn build_snapshot_payload<F>(
    tasks: &[Task],
    state: &mut SyncStateDoc,
    device_id: &str,
    device_name: &str,
    platform: &str,
    local_hash_fn: F,
) -> SyncSnapshotPayload
where
    F: Fn(&str) -> Option<String>,
{
    ensure_local_metadata(tasks, state, device_id);
    gc_tombstones(state, Utc::now());

    let bundles: Vec<WireTaskBundle> = tasks
        .iter()
        .map(|task| {
            let mut normalized = task.clone();
            normalize_task_paths(&mut normalized);
            let meta = state.task_meta.get(&task.id).cloned().unwrap_or_default();
            let mut attachment_hashes = BTreeMap::new();
            if let Some(atts) = normalized.attachments.as_deref() {
                for att in atts {
                    if let Some(path) = att.path.as_deref() {
                        if let Some(hash) = local_hash_fn(path) {
                            attachment_hashes.insert(path.to_string(), hash);
                        }
                    }
                }
            }
            WireTaskBundle {
                task: normalized,
                meta,
                attachment_hashes,
            }
        })
        .collect();

    SyncSnapshotPayload {
        mode: state.mode,
        mode_updated_at: state.mode_updated_at.clone(),
        hlc: state.hlc.clone(),
        device_name: device_name.to_string(),
        platform: platform.to_string(),
        tasks: bundles,
        tombstones: state.tombstones.clone(),
    }
}

#[allow(dead_code)]
pub fn attachment_paths_for_task(task: &Task) -> Vec<String> {
    task.attachments
        .as_deref()
        .unwrap_or(&[])
        .iter()
        .filter_map(|a: &Attachment| a.path.as_deref().map(normalize_attachment_path))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{Priority, Subtask};
    use crate::sync::types::{SyncMode, TrustedPeer};
    use serde_json::json;

    fn make_task(id: &str, title: &str) -> Task {
        let mut t = Task::new(title.into(), None, Some(Priority::Medium), None, None, None, false, None);
        t.id = id.into();
        t
    }

    fn make_peer(id: &str) -> TrustedPeer {
        TrustedPeer {
            device_id: id.into(),
            device_name: "Peer".into(),
            platform: "macos".into(),
            public_key: "pk".into(),
            last_known_addr: None,
            paired_at: Utc::now().to_rfc3339(),
            last_sync_at: None,
            last_acked_hlc: Hlc::zero(),
        }
    }

    #[test]
    fn first_time_bidirectional_merge_keeps_union_of_both_devices() {
        let mut state_a = SyncStateDoc::default();
        let mut state_b = SyncStateDoc::default();
        let tasks_a = vec![make_task("t1", "From A")];
        let tasks_b = vec![make_task("t2", "From B")];

        let snap_b = build_snapshot_payload(&tasks_b, &mut state_b, "dev-b", "B", "windows", |_| None);
        let merged_a = merge_remote_snapshot(&tasks_a, &mut state_a, &snap_b, "dev-b", "dev-a", |_| None);

        assert_eq!(merged_a.merged_tasks.len(), 2);
        assert!(merged_a.merged_tasks.iter().any(|t| t.id == "t1" && t.title == "From A"));
        assert!(merged_a.merged_tasks.iter().any(|t| t.id == "t2" && t.title == "From B"));
    }

    #[test]
    fn concurrent_field_edits_and_subtasks_merge_without_overwriting_each_other() {
        let base = make_task("t1", "Original");
        let mut state_a = SyncStateDoc::default();
        let mut state_b = SyncStateDoc::default();

        // Both devices start with the same base task
        record_local_task_upsert(None, &base, &mut state_a, "dev-a");
        state_b.task_meta = state_a.task_meta.clone();
        state_b.hlc = state_a.hlc.clone();

        // Device A edits title and adds subtask s1
        let mut task_a = base.clone();
        task_a.title = "Edited Title on A".into();
        task_a.subtasks = Some(vec![Subtask {
            id: "s1".into(),
            title: "Sub A".into(),
            completed: false,
            order: 0,
            created_at: None,
            updated_at: None,
            extra: BTreeMap::new(),
        }]);
        record_local_task_upsert(Some(&base), &task_a, &mut state_a, "dev-a");

        // Device B pins the task, marks priority High, and adds subtask s2
        let mut task_b = base.clone();
        task_b.is_pinned = true;
        task_b.priority = Priority::High;
        task_b.subtasks = Some(vec![Subtask {
            id: "s2".into(),
            title: "Sub B".into(),
            completed: true,
            order: 0,
            created_at: None,
            updated_at: None,
            extra: BTreeMap::new(),
        }]);
        record_local_task_upsert(Some(&base), &task_b, &mut state_b, "dev-b");

        let snap_b = build_snapshot_payload(&[task_b], &mut state_b, "dev-b", "B", "windows", |_| None);
        let outcome = merge_remote_snapshot(&[task_a], &mut state_a, &snap_b, "dev-b", "dev-a", |_| None);

        let merged = &outcome.merged_tasks[0];
        assert_eq!(merged.title, "Edited Title on A");
        assert!(merged.is_pinned);
        assert_eq!(merged.priority, Priority::High);
        let subs = merged.subtasks.as_ref().expect("subtasks present");
        assert_eq!(subs.len(), 2);
        assert!(subs.iter().any(|s| s.id == "s1"));
        assert!(subs.iter().any(|s| s.id == "s2" && s.completed));
    }

    #[test]
    fn deletion_tombstone_prevents_resurrection_and_gcs_after_ack_or_7_days() {
        let base = make_task("t1", "Delete Me");
        let mut state_a = SyncStateDoc::default();
        let mut state_b = SyncStateDoc::default();
        state_a.trusted_peers.push(make_peer("dev-b"));
        state_b.trusted_peers.push(make_peer("dev-a"));

        record_local_task_upsert(None, &base, &mut state_a, "dev-a");
        state_b.task_meta = state_a.task_meta.clone();
        state_b.hlc = state_a.hlc.clone();

        // Device A deletes t1
        record_local_task_delete("t1", &mut state_a, "dev-a");
        assert_eq!(state_a.tombstones.len(), 1);

        // Device A sends snapshot to B -> B deletes t1 and tombstone gets acked & GC'd
        let snap_a = build_snapshot_payload(&[], &mut state_a, "dev-a", "A", "macos", |_| None);
        let outcome_b = merge_remote_snapshot(&[base], &mut state_b, &snap_a, "dev-a", "dev-b", |_| None);
        assert!(outcome_b.merged_tasks.is_empty());
        assert_eq!(outcome_b.deleted_task_ids, vec!["t1".to_string()]);
        // All trusted peers (dev-a) acked -> GC cleans tombstone immediately
        assert!(state_b.tombstones.is_empty());

        // Verify 7-day expiry GC when peer hasn't acked
        state_a.tombstones[0].deleted_at = (Utc::now() - Duration::days(8)).to_rfc3339();
        gc_tombstones(&mut state_a, Utc::now());
        assert!(state_a.tombstones.is_empty());
    }

    #[test]
    fn unknown_future_version_fields_are_preserved_across_merge_and_roundtrip() {
        let raw_future_task = json!({
            "id": "future-1",
            "title": "Future Task",
            "description": null,
            "completed": false,
            "priority": "high",
            "dueDate": null,
            "createdAt": "2026-12-07T08:00:00Z",
            "updatedAt": "2026-12-07T08:00:00Z",
            "futureTags": ["work", "urgent"],
            "futureEstimateMin": 45
        });
        let future_task: Task = serde_json::from_value(raw_future_task).expect("deserialize");
        assert_eq!(future_task.extra.get("futureTags"), Some(&json!(["work", "urgent"])));

        let mut state_new = SyncStateDoc::default();
        let mut state_old = SyncStateDoc::default();
        record_local_task_upsert(None, &future_task, &mut state_new, "dev-new");

        let snap = build_snapshot_payload(&[future_task], &mut state_new, "dev-new", "New", "macos", |_| None);
        let merged = merge_remote_snapshot(&[], &mut state_old, &snap, "dev-new", "dev-old", |_| None);

        let serialized = serde_json::to_value(&merged.merged_tasks[0]).expect("serialize");
        assert_eq!(serialized["futureTags"], json!(["work", "urgent"]));
        assert_eq!(serialized["futureEstimateMin"], json!(45));
    }

    #[test]
    fn shared_sync_mode_converges_to_newer_hlc_and_flags_oversized_attachments() {
        let mut state_a = SyncStateDoc::default();
        let mut state_b = SyncStateDoc::default();
        state_a.mode = SyncMode::Auto;
        state_a.mode_updated_at = state_a.hlc.tick(1000, "dev-a");

        state_b.mode = SyncMode::Manual;
        state_b.mode_updated_at = state_b.hlc.tick(2000, "dev-b");

        let mut task_b = make_task("att-1", "With Large File");
        task_b.attachments = Some(vec![Attachment {
            id: "a1".into(),
            name: "huge.zip".into(),
            size: MAX_ATTACHMENT_SYNC_BYTES + 1,
            file_type: "application/zip".into(),
            data: None,
            path: Some("att-1\\a1.zip".into()),
            created_at: Utc::now().to_rfc3339(),
            extra: BTreeMap::new(),
        }]);
        record_local_task_upsert(None, &task_b, &mut state_b, "dev-b");

        let snap_b = build_snapshot_payload(&[task_b], &mut state_b, "dev-b", "B", "windows", |_| {
            Some("deadbeef".into())
        });
        let outcome = merge_remote_snapshot(&[], &mut state_a, &snap_b, "dev-b", "dev-a", |_| None);

        assert!(outcome.mode_changed);
        assert_eq!(state_a.mode, SyncMode::Manual);
        assert_eq!(outcome.skipped_large_attachments, vec!["huge.zip".to_string()]);
        assert!(outcome.missing_attachments.is_empty());
        // Path normalized to forward slash
        assert_eq!(
            outcome.merged_tasks[0].attachments.as_ref().unwrap()[0].path.as_deref(),
            Some("att-1/a1.zip")
        );
    }
}
