import Foundation

public struct TaskSnapshot: Identifiable, Hashable, Sendable {
    public var id: UUID
    public var title: String
    public var completed: Bool
    public var priority: TaskPriority
    public var createdAt: Date

    public init(id: UUID, title: String, completed: Bool, priority: TaskPriority, createdAt: Date) {
        self.id = id
        self.title = title
        self.completed = completed
        self.priority = priority
        self.createdAt = createdAt
    }
}

public enum TaskOrdering {
    /// 一条平铺列表：未完成在前，其次按高 / 中 / 低，同级里较新的在前。
    public static func isBefore(_ lhs: TaskSnapshot, _ rhs: TaskSnapshot) -> Bool {
        if lhs.completed != rhs.completed { return !lhs.completed }
        if lhs.priority.sortIndex != rhs.priority.sortIndex {
            return lhs.priority.sortIndex < rhs.priority.sortIndex
        }
        return lhs.createdAt > rhs.createdAt
    }

    public static func ordered(_ tasks: [TaskSnapshot]) -> [TaskSnapshot] {
        tasks.sorted(by: isBefore)
    }
}
