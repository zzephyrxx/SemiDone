import SemiDoneShared
import SwiftUI

struct TaskRow: View {
    let title: String
    let completed: Bool
    let priority: TaskPriority
    var onToggle: () -> Void
    var onPriority: (TaskPriority) -> Void
    var onDelete: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Button(action: onToggle) {
                Image(systemName: completed ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(completed ? Color.secondary : markerColor)
                    .frame(width: 22, height: 22)
            }
            .buttonStyle(.borderless)
            .help(completed ? "标为未完成" : "标为完成")
            .accessibilityLabel(completed ? "标为未完成" : "标为完成")

            Text(title)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .strikethrough(completed)
                .foregroundStyle(completed ? .secondary : .primary)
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
