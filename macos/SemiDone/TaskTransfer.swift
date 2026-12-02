import Foundation
import SemiDoneShared
import SwiftData

struct TaskTransferFile: Codable {
    var tasks: [TaskRecord]
    var exportDate: Date

    struct TaskRecord: Codable {
        var id: UUID
        var title: String
        var description: String
        var completed: Bool
        var priority: String
        var dueDate: Date?
        var isPinned: Bool
        var recurrence: String?
        var recurrenceInterval: Int
        var createdAt: Date
        var updatedAt: Date
    }
}

enum TaskTransfer {
    static func exportData(tasks: [TaskItem]) throws -> Data {
        let file = TaskTransferFile(
            tasks: tasks.map { task in
                TaskTransferFile.TaskRecord(
                    id: task.uuid,
                    title: task.title,
                    description: task.notes,
                    completed: task.completed,
                    priority: task.priority.rawValue,
                    dueDate: task.dueDate,
                    isPinned: task.isPinned,
                    recurrence: task.repeatUnit.isEmpty ? nil : task.repeatUnit,
                    recurrenceInterval: max(1, task.repeatInterval),
                    createdAt: task.createdAt,
                    updatedAt: task.updatedAt
                )
            },
            exportDate: Date()
        )
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        return try encoder.encode(file)
    }

    static func importData(_ data: Data, into context: ModelContext) throws -> Int {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let file = try decoder.decode(TaskTransferFile.self, from: data)
        let existing = try context.fetch(FetchDescriptor<TaskItem>())
        for task in existing {
            for attachment in task.attachments {
                AttachmentFiles.remove(storedName: attachment.storedName)
            }
            context.delete(task)
        }
        for record in file.tasks {
            let priority = TaskPriority(rawValue: record.priority) ?? .medium
            let task = TaskItem(title: record.title, priority: priority)
            task.uuid = record.id
            task.notes = record.description
            task.completed = record.completed
            task.dueDate = record.dueDate
            task.isPinned = record.isPinned
            task.repeatUnit = record.recurrence ?? ""
            task.repeatInterval = max(1, record.recurrenceInterval)
            task.createdAt = record.createdAt
            task.updatedAt = record.updatedAt
            context.insert(task)
        }
        try context.save()
        return file.tasks.count
    }
}
