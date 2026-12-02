import Foundation
import SwiftData

@Model
public final class TaskItem {
    @Attribute(.unique) public var uuid: UUID = UUID()
    public var title: String = ""
    public var notes: String = ""
    public var completed: Bool = false
    public var priority: TaskPriority = TaskPriority.medium
    public var dueDate: Date?
    public var isPinned: Bool = false
    /// 空字符串表示不重复。取值 day / week / month。
    public var repeatUnit: String = ""
    public var repeatInterval: Int = 1
    public var createdAt: Date = Date()
    public var updatedAt: Date = Date()
    @Relationship(deleteRule: .cascade, inverse: \TaskAttachment.task)
    public var attachments: [TaskAttachment] = []

    public init(title: String, priority: TaskPriority = .medium) {
        self.uuid = UUID()
        self.title = title
        self.notes = ""
        self.completed = false
        self.priority = priority
        self.isPinned = false
        self.repeatUnit = ""
        self.repeatInterval = 1
        self.createdAt = Date()
        self.updatedAt = Date()
        self.attachments = []
    }

    public var recurrence: RepeatUnit? {
        get { repeatUnit.isEmpty ? nil : RepeatUnit(rawValue: repeatUnit) }
        set { repeatUnit = newValue?.rawValue ?? "" }
    }

    public var listItem: TaskListItem {
        TaskListItem(
            id: uuid,
            title: title,
            notes: notes,
            completed: completed,
            priority: priority,
            dueDate: dueDate,
            isPinned: isPinned,
            createdAt: createdAt,
            updatedAt: updatedAt
        )
    }

    public var snapshot: TaskSnapshot {
        TaskSnapshot(
            id: uuid,
            title: title,
            completed: completed,
            priority: priority,
            createdAt: createdAt,
            isPinned: isPinned
        )
    }
}
