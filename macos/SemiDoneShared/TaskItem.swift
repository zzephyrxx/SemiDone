import Foundation
import SwiftData

@Model
public final class TaskItem {
    @Attribute(.unique) public var uuid: UUID = UUID()
    public var title: String = ""
    public var completed: Bool = false
    public var priority: TaskPriority = TaskPriority.medium
    public var createdAt: Date = Date()

    public init(title: String, priority: TaskPriority = .medium) {
        self.uuid = UUID()
        self.title = title
        self.completed = false
        self.priority = priority
        self.createdAt = Date()
    }

    public var snapshot: TaskSnapshot {
        TaskSnapshot(
            id: uuid,
            title: title,
            completed: completed,
            priority: priority,
            createdAt: createdAt
        )
    }
}
