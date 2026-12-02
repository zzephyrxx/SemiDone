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
    @FocusState private var composerFocused: Bool

    private var ordered: [TaskItem] {
        tasks.sorted { TaskOrdering.isBefore($0.snapshot, $1.snapshot) }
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
                Divider()
                taskList
            }
            .navigationTitle("待办")
            .frame(minWidth: 320)
        } detail: {
            if let task = ordered.first(where: { $0.uuid == selection }) {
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

    @ViewBuilder
    private var taskList: some View {
        if ordered.isEmpty {
            ContentUnavailableView(
                "没有待办",
                systemImage: "checklist",
                description: Text("在上方输入标题，回车即可添加。")
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            List(selection: $selection) {
                ForEach(ordered) { task in
                    TaskRow(
                        title: task.title,
                        notes: task.notes,
                        completed: task.completed,
                        priority: task.priority,
                        dueDate: task.dueDate,
                        isPinned: task.isPinned,
                        repeatLabel: task.recurrence?.listLabel,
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
        guard let selection, let task = ordered.first(where: { $0.uuid == selection }) else { return }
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
    }
}

#Preview {
    ContentView()
        .modelContainer(SharedStore.previewContainer())
}
