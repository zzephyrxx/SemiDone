import Foundation

public struct TaskSnapshot: Identifiable, Hashable, Sendable {
    public var id: UUID
    public var title: String
    public var completed: Bool
    public var priority: TaskPriority
    public var createdAt: Date
    public var isPinned: Bool

    public init(
        id: UUID,
        title: String,
        completed: Bool,
        priority: TaskPriority,
        createdAt: Date,
        isPinned: Bool = false
    ) {
        self.id = id
        self.title = title
        self.completed = completed
        self.priority = priority
        self.createdAt = createdAt
        self.isPinned = isPinned
    }
}

public enum TaskOrdering {
    /// 一条平铺列表：未完成在前，置顶在前，同组里较新的在前。
    public static func isBefore(_ lhs: TaskSnapshot, _ rhs: TaskSnapshot) -> Bool {
        if lhs.completed != rhs.completed { return !lhs.completed }
        if lhs.isPinned != rhs.isPinned { return lhs.isPinned }
        return lhs.createdAt > rhs.createdAt
    }

    public static func ordered(_ tasks: [TaskSnapshot]) -> [TaskSnapshot] {
        tasks.sorted(by: isBefore)
    }
}
