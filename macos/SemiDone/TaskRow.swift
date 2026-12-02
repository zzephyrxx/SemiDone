import SemiDoneShared
import SwiftUI

struct TaskRow: View {
    let title: String
    let notes: String
    let completed: Bool
    let priority: TaskPriority
    let dueDate: Date?
    let isPinned: Bool
    let repeatLabel: String?
    let createdAt: Date
    var onToggle: () -> Void
    var onPriority: (TaskPriority) -> Void
    var onPin: () -> Void
    var onDelete: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Button(action: onToggle) {
                Image(systemName: completed ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(completed ? Color.secondary : markerColor)
                    .frame(width: 22, height: 22)
            }
            .buttonStyle(.borderless)
            .help(completed ? "标为未完成" : "标为完成")
            .accessibilityLabel(completed ? "标为未完成" : "标为完成")

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    if isPinned {
                        Image(systemName: "pin.fill")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .accessibilityLabel("已置顶")
                    }
                    Text(title)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .strikethrough(completed)
                        .foregroundStyle(completed ? .secondary : .primary)
                }
                if !notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Text(notes)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                HStack(spacing: 8) {
                    if let dueDate {
                        Label(dueDate.formatted(date: .abbreviated, time: .omitted), systemImage: "calendar")
                    }
                    if let repeatLabel {
                        Label(repeatLabel, systemImage: "repeat")
                    }
                    Label("创建于 \(createdAt.formatted(.relative(presentation: .named)))", systemImage: "clock")
                }
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Picker("优先级", selection: priorityBinding) {
                ForEach(TaskPriority.allCases) { item in
                    Text(item.label).tag(item)
                }
            }
            .pickerStyle(.menu)
            .labelsHidden()
            .frame(width: 64)
            .accessibilityLabel("优先级")
        }
        .padding(.vertical, 2)
        .contextMenu {
            Button(isPinned ? "取消置顶" : "置顶", action: onPin)
            Button("删除", role: .destructive, action: onDelete)
        }
    }

    private var priorityBinding: Binding<TaskPriority> {
        Binding(get: { priority }, set: onPriority)
    }

    private var markerColor: Color {
        switch priority {
        case .high: .orange
        case .medium: .primary
        case .low: .secondary
        }
    }
}
