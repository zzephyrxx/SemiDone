import Foundation

public enum TaskPriority: String, Codable, CaseIterable, Identifiable, Sendable {
    case high
    case medium
    case low

    public var id: String { rawValue }

    /// 界面上只显示这三个字。
    public var label: String {
        switch self {
        case .high: "高"
        case .medium: "中"
        case .low: "低"
        }
    }

    /// 未完成任务里，高优先于中，中优先于低。
    public var sortIndex: Int {
        switch self {
        case .high: 0
        case .medium: 1
        case .low: 2
        }
    }
}
