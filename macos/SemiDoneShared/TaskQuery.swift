import Foundation

public enum TaskStatusFilter: String, CaseIterable, Identifiable, Sendable {
    case all
    case pending
    case today
    case overdue
    case completed

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .all: "全部"
        case .pending: "待完成"
        case .today: "今日到期"
        case .overdue: "已逾期"
        case .completed: "已完成"
        }
    }
}

public enum TaskSortField: String, CaseIterable, Identifiable, Sendable {
    case dueDate
    case priority
    case createdAt
    case updatedAt

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .dueDate: "截止时间"
        case .priority: "优先级"
        case .createdAt: "创建时间"
        case .updatedAt: "更新时间"
        }
    }
}

public struct TaskSort: Equatable, Sendable {
    public var field: TaskSortField = .createdAt
    public var descending: Bool = true

    public init(field: TaskSortField = .createdAt, descending: Bool = true) {
        self.field = field
        self.descending = descending
    }

    public mutating func select(_ field: TaskSortField) {
        if self.field == field {
            descending.toggle()
        } else {
            self.field = field
            descending = true
        }
    }
}

public struct TaskListItem: Identifiable, Equatable, Sendable {
    public var id: UUID
    public var title: String
    public var notes: String
    public var completed: Bool
    public var priority: TaskPriority
    public var dueDate: Date?
    public var isPinned: Bool
    public var createdAt: Date
    public var updatedAt: Date

    public init(
        id: UUID,
        title: String,
        notes: String,
        completed: Bool,
        priority: TaskPriority,
        dueDate: Date?,
        isPinned: Bool,
        createdAt: Date,
        updatedAt: Date
    ) {
        self.id = id
        self.title = title
        self.notes = notes
        self.completed = completed
        self.priority = priority
        self.dueDate = dueDate
        self.isPinned = isPinned
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }
}

public enum TaskQuery {
    public static func apply(
        _ items: [TaskListItem],
        filter: TaskStatusFilter,
        search: String,
        sort: TaskSort,
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> [TaskListItem] {
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let today = calendar.startOfDay(for: now)
        var pinned: [TaskListItem] = []
        var rest: [TaskListItem] = []
        for item in items {
            guard matches(item, filter: filter, today: today, calendar: calendar) else { continue }
            if !query.isEmpty,
               !item.title.localizedStandardContains(query),
               !item.notes.localizedStandardContains(query) {
                continue
            }
            if item.isPinned {
                pinned.append(item)
            } else {
                rest.append(item)
            }
        }
        let ordered = sorted(pinned, by: sort) + sorted(rest, by: sort)
        guard filter == .all else { return ordered }
        return ordered.filter { !$0.completed } + ordered.filter(\.completed)
    }

    private static func matches(
        _ item: TaskListItem,
        filter: TaskStatusFilter,
        today: Date,
        calendar: Calendar
    ) -> Bool {
        switch filter {
        case .all:
            return true
        case .pending:
            return !item.completed
        case .completed:
            return item.completed
        case .today:
            guard !item.completed, let dueDate = item.dueDate else { return false }
            return calendar.isDate(dueDate, inSameDayAs: today)
        case .overdue:
            guard !item.completed, let dueDate = item.dueDate else { return false }
            return calendar.startOfDay(for: dueDate) < today
        }
    }

    private static func sorted(_ items: [TaskListItem], by sort: TaskSort) -> [TaskListItem] {
        let multiplier: Double = sort.descending ? -1 : 1
        return items.sorted { lhs, rhs in
            (value(lhs, field: sort.field) - value(rhs, field: sort.field)) * multiplier < 0
        }
    }

    private static func value(_ item: TaskListItem, field: TaskSortField) -> Double {
        switch field {
        case .dueDate:
            return item.dueDate?.timeIntervalSinceReferenceDate ?? .infinity
        case .priority:
            switch item.priority {
            case .high: return 3
            case .medium: return 2
            case .low: return 1
            }
        case .createdAt:
            return item.createdAt.timeIntervalSinceReferenceDate
        case .updatedAt:
            return item.updatedAt.timeIntervalSinceReferenceDate
        }
    }
}
