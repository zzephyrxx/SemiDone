import AppIntents
import Foundation
import SemiDoneShared
import SwiftUI
import WidgetKit

struct TaskListEntry: TimelineEntry {
    var date: Date
    var tasks: [TaskSnapshot]
    var totalCount: Int
    var unavailable: Bool

    static let sample = TaskListEntry(
        date: .now,
        tasks: [
            TaskSnapshot(id: UUID(), title: "写周报", completed: false, priority: .high, createdAt: .now),
            TaskSnapshot(id: UUID(), title: "买菜", completed: false, priority: .medium, createdAt: .now),
            TaskSnapshot(id: UUID(), title: "回复邮件", completed: true, priority: .low, createdAt: .now),
        ],
        totalCount: 3,
        unavailable: false
    )
}

struct TaskListProvider: TimelineProvider {
    func placeholder(in context: Context) -> TaskListEntry { .sample }

    func getSnapshot(in context: Context, completion: @escaping (TaskListEntry) -> Void) {
        completion(context.isPreview ? .sample : load())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TaskListEntry>) -> Void) {
        let entry = load()
        let next = Calendar.current.date(byAdding: .minute, value: 15, to: .now) ?? .now.addingTimeInterval(900)
        completion(Timeline(entries: [entry], policy: .after(next)))
    }

    private func load() -> TaskListEntry {
        do {
            let tasks = try SharedStore.snapshots()
            return TaskListEntry(
                date: .now,
                tasks: Array(tasks.prefix(40)),
                totalCount: tasks.count,
                unavailable: false
            )
        } catch {
            return TaskListEntry(date: .now, tasks: [], totalCount: 0, unavailable: true)
        }
    }
}

struct TaskListWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "com.semidone.macos.tasks", provider: TaskListProvider()) { entry in
            TaskListWidgetView(entry: entry)
        }
        .configurationDisplayName("待办")
        .description("查看事半待办，并勾选完成。")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}

struct TaskListWidgetView: View {
    var entry: TaskListEntry
    @Environment(\.widgetFamily) private var family

    private var visibleTasks: [TaskSnapshot] {
        Array(entry.tasks.prefix(rowLimit))
    }

    private var rowLimit: Int {
        switch family {
        case .systemSmall: 3
        case .systemMedium: 5
        case .systemLarge: 9
        case .systemExtraLarge: 14
        default: 5
        }
    }

    private var remainingCount: Int {
        entry.totalCount - visibleTasks.count
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("事半")
                .font(.headline)
            content
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(.background, for: .widget)
    }

    @ViewBuilder
    private var content: some View {
        if entry.unavailable {
            Text("请先打开事半，并确认已启用 App Group。")
                .font(.caption)
                .foregroundStyle(.secondary)
        } else if entry.tasks.isEmpty {
            Text("没有待办")
                .foregroundStyle(.secondary)
        } else {
            ForEach(visibleTasks) { task in
                row(task)
            }
            if remainingCount > 0 {
                Text("还有 \(remainingCount) 项")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func row(_ task: TaskSnapshot) -> some View {
        HStack(spacing: 6) {
            Button(intent: ToggleTaskIntent(taskID: task.id)) {
                Image(systemName: task.completed ? "checkmark.circle.fill" : "circle")
                    .font(.body)
                    .foregroundStyle(task.completed ? Color.secondary : markerColor(task.priority))
                    .frame(width: 22, height: 22)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(task.completed ? "标为未完成 \(task.title)" : "标为完成 \(task.title)")
            Text(task.title)
                .font(.body)
                .lineLimit(1)
                .strikethrough(task.completed)
                .foregroundStyle(task.completed ? .secondary : .primary)
            Spacer(minLength: 4)
            Text(task.priority.label)
                .font(.caption)
                .foregroundStyle(.secondary)
                .accessibilityLabel("优先级\(task.priority.label)")
        }
    }

    private func markerColor(_ priority: TaskPriority) -> Color {
        switch priority {
        case .high: .orange
        case .medium: .primary
        case .low: .secondary
        }
    }
}

#Preview(as: .systemMedium) {
    TaskListWidget()
} timeline: {
    TaskListEntry.sample
}
