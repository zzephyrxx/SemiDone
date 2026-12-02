import Foundation
import SwiftData

public enum RepeatUnit: String, CaseIterable, Identifiable, Sendable {
    case day
    case week
    case month

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .day: "天"
        case .week: "周"
        case .month: "月"
        }
    }

    /// 列表上的短标签，和原来的日 / 周 / 月重复一致。
    public var listLabel: String {
        switch self {
        case .day: "日重复"
        case .week: "周重复"
        case .month: "月重复"
        }
    }
}

public enum RepeatSchedule {
    public static func summary(unit: RepeatUnit, interval: Int) -> String {
        let count = max(1, interval)
        if count == 1 {
            switch unit {
            case .day: return "每天重复"
            case .week: return "每周重复"
            case .month: return "每月重复"
            }
        }
        return "每\(count)\(unit.label)重复"
    }

    public static func nextDate(from base: Date, unit: RepeatUnit, interval: Int, calendar: Calendar = .current) -> Date {
        let count = max(1, interval)
        let component: Calendar.Component
        switch unit {
        case .day: component = .day
        case .week: component = .weekOfYear
        case .month: component = .month
        }
        return calendar.date(byAdding: component, value: count, to: base) ?? base
    }
}

public enum TaskCompletion {
    /// 完成一条循环待办时清掉它自己的重复，并另建下一条。
    public static func toggle(_ task: TaskItem, in context: ModelContext) {
        if !task.completed, let unit = task.recurrence {
            let base = task.dueDate ?? Date()
            let next = RepeatSchedule.nextDate(from: base, unit: unit, interval: task.repeatInterval)
            task.completed = true
            task.repeatUnit = ""
            task.updatedAt = Date()
            let followUp = TaskItem(title: task.title, priority: task.priority)
            followUp.notes = task.notes
            followUp.dueDate = next
            followUp.repeatUnit = unit.rawValue
            followUp.repeatInterval = max(1, task.repeatInterval)
            context.insert(followUp)
        } else {
            task.completed.toggle()
            task.updatedAt = Date()
        }
    }
}
