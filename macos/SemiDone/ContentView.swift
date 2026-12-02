import Foundation
import SemiDoneShared
import SwiftData
import SwiftUI
import WidgetKit

struct ContentView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \TaskItem.createdAt, order: .reverse) private var tasks: [TaskItem]

    @State private var draftTitle = ""
    @State private var draftPriority: TaskPriority = .medium
    @State private var selection: UUID?
    @State private var saveError: String?
    @State private var statusFilter: TaskStatusFilter = .all
    @State private var searchText = ""
    @State private var taskSort = TaskSort()
    @FocusState private var composerFocused: Bool

    private var visible: [TaskItem] {
        let items = tasks.map(\.listItem)
        let order = TaskQuery.apply(items, filter: statusFilter, search: searchText, sort: taskSort)
        let byID = Dictionary(uniqueKeysWithValues: tasks.map { ($0.uuid, $0) })
        return order.compactMap { byID[$0.id] }
    }

    private var trimmedDraft: String {
        draftTitle.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        NavigationSplitView {
            VStack(spacing: 0) {
                composer
                if let saveError {
                    Text(saveError)
                        .font(.caption)
                        .foregroundStyle(.red)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                        .padding(.bottom, 8)
                }
                filters
                Divider()
                taskList
            }
            .navigationTitle("待办")
            .frame(minWidth: 320)
        } detail: {
            if let task = visible.first(where: { $0.uuid == selection }) {
                TaskDetailView(task: task, onPersist: persist)
            } else {
                ContentUnavailableView(
                    "选择一条待办",
                    systemImage: "checklist",
                    description: Text("在左侧添加或选择待办，查看描述、日期、置顶、重复和附件。")
                )
            }
        }
        .frame(minWidth: 760, minHeight: 480)
        .onAppear {
            WidgetCenter.shared.reloadAllTimelines()
            ReminderScheduler.reschedule(tasks: tasks)
        }
    }

    private var composer: some View {
        HStack(spacing: 8) {
            TextField("新任务", text: $draftTitle)
                .textFieldStyle(.plain)
                .focused($composerFocused)
                .onSubmit(addTask)
            Picker("优先级", selection: $draftPriority) {
                ForEach(TaskPriority.allCases) { priority in
                    Text(priority.label).tag(priority)
                }
            }
            .pickerStyle(.menu)
            .labelsHidden()
            .frame(width: 56)
            .accessibilityLabel("新任务优先级")
            Button("添加", action: addTask)
                .disabled(trimmedDraft.isEmpty)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    private var filters: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.secondary)
                TextField("搜索待办…", text: $searchText)
                    .textFieldStyle(.plain)
                if !searchText.isEmpty {
                    Button {
                        searchText = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(.secondary)
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel("清除搜索")
                }
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(TaskStatusFilter.allCases) { filter in
                        Button(filter.label) { statusFilter = filter }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                            .tint(statusFilter == filter ? Color.accentColor : Color.secondary)
                    }
                }
            }
            .accessibilityLabel("筛选待办")
            HStack {
                Text(summaryText)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Menu {
                    ForEach(TaskSortField.allCases) { field in
                        Button {
                            taskSort.select(field)
                        } label: {
                            if taskSort.field == field {
                                Label(field.label, systemImage: taskSort.descending ? "arrow.down" : "arrow.up")
                            } else {
                                Text(field.label)
                            }
                        }
                    }
                } label: {
                    Label(taskSort.field.label, systemImage: "arrow.up.arrow.down")
                        .font(.caption)
                }
                .menuStyle(.borderlessButton)
                .fixedSize()
                .accessibilityLabel("排序")
            }
            if !searchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text("搜索“\(searchText.trimmingCharacters(in: .whitespacesAndNewlines))”的结果")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 10)
    }

    private var summaryText: String {
        let count = statusFilter == .all ? tasks.count : visible.count
        return "\(statusFilter.label) · \(count) 个待办"
    }

    private var emptyMessage: String {
        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !query.isEmpty {
            return "没有找到包含“\(query)”的待办"
        }
        switch statusFilter {
        case .completed: return "还没有完成的待办"
        case .pending: return "没有待完成的待办"
        case .overdue: return "没有逾期的待办"
        case .today: return "今天没有到期的待办"
        case .all: return "还没有待办哦，要不要添加一个？"
        }
    }

    @ViewBuilder
    private var taskList: some View {
        if visible.isEmpty {
            ContentUnavailableView(
                "没有待办",
                systemImage: "checklist",
                description: Text(emptyMessage)
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            List(selection: $selection) {
                ForEach(visible) { task in
                    TaskRow(
                        title: task.title,
                        notes: task.notes,
                        completed: task.completed,
                        priority: task.priority,
                        dueDate: task.dueDate,
                        isPinned: task.isPinned,
                        repeatLabel: task.recurrence?.listLabel,
                        createdAt: task.createdAt,
                        onToggle: { toggle(task) },
                        onPriority: { setPriority($0, on: task) },
                        onPin: { setPinned(!task.isPinned, on: task) },
                        onDelete: { delete(task) }
                    )
                    .tag(task.uuid)
                }
            }
            .listStyle(.inset)
            .alternatingRowBackgrounds()
            .onDeleteCommand(perform: deleteSelected)
        }
    }

    private func addTask() {
        let title = trimmedDraft
        guard !title.isEmpty else { return }
        modelContext.insert(TaskItem(title: title, priority: draftPriority))
        draftTitle = ""
        persist()
        composerFocused = true
    }

    private func toggle(_ task: TaskItem) {
        TaskCompletion.toggle(task, in: modelContext)
        persist()
    }

    private func setPriority(_ priority: TaskPriority, on task: TaskItem) {
        task.priority = priority
        task.updatedAt = Date()
        persist()
    }

    private func setPinned(_ pinned: Bool, on task: TaskItem) {
        task.isPinned = pinned
        task.updatedAt = Date()
        persist()
    }

    private func delete(_ task: TaskItem) {
        if selection == task.uuid { selection = nil }
        for attachment in task.attachments {
            AttachmentFiles.remove(storedName: attachment.storedName)
        }
        modelContext.delete(task)
        persist()
    }

    private func deleteSelected() {
        guard let selection, let task = visible.first(where: { $0.uuid == selection }) else { return }
        delete(task)
    }

    private func persist() {
        do {
            try modelContext.save()
            saveError = nil
        } catch {
            saveError = error.localizedDescription
        }
        WidgetCenter.shared.reloadAllTimelines()
        ReminderScheduler.reschedule(tasks: tasks)
    }
}

#Preview {
    ContentView()
        .modelContainer(SharedStore.previewContainer())
}
