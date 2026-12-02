import Foundation
import SwiftData

public enum StoreError: LocalizedError, Equatable {
    case openFailed(String)

    public var errorDescription: String? {
        switch self {
        case .openFailed(let detail):
            "待办数据无法打开。\(detail)"
        }
    }
}

/// SwiftData 存储放在当前进程的沙盒容器里。
/// 开发描述文件没有包含 App Group 时，往 Group Containers 写文件会被沙盒拒绝
///（NSCocoaErrorDomain 513，界面上是 SwiftData 错误 1）。应用自己的容器允许写入。
public enum SharedStore {
    public static let storeName = "SemiDone"

    private static let lock = NSLock()
    private static var cached: ModelContainer?

    public static func container() throws -> ModelContainer {
        try container(at: nil)
    }

    /// `storeURL` 为空时使用应用沙盒。有值时打开该文件，调用方须已取得沙盒访问权。
    public static func container(at storeURL: URL?) throws -> ModelContainer {
        lock.lock()
        defer { lock.unlock() }
        if let cached { return cached }
        let made = try makeContainer(inMemory: false, storeURL: storeURL)
        cached = made
        return made
    }

    public static func previewContainer() -> ModelContainer {
        do {
            let container = try makeContainer(inMemory: true)
            let context = ModelContext(container)
            context.insert(TaskItem(title: "写周报", priority: .high))
            context.insert(TaskItem(title: "买菜", priority: .medium))
            let done = TaskItem(title: "回复邮件", priority: .low)
            done.completed = true
            context.insert(done)
            try context.save()
            return container
        } catch {
            fatalError("预览数据库创建失败：\(error)")
        }
    }

    public static func snapshots() throws -> [TaskSnapshot] {
        let context = ModelContext(try container())
        let items = try context.fetch(FetchDescriptor<TaskItem>())
        return TaskOrdering.ordered(items.map(\.snapshot))
    }

    public static func toggleCompleted(uuid: UUID) throws {
        let context = ModelContext(try container())
        let items = try context.fetch(FetchDescriptor<TaskItem>())
        guard let task = items.first(where: { $0.uuid == uuid }) else { return }
        TaskCompletion.toggle(task, in: context)
        try context.save()
    }

    private static func makeContainer(inMemory: Bool, storeURL: URL? = nil) throws -> ModelContainer {
        let schema = Schema([TaskItem.self, TaskAttachment.self])
        let configuration: ModelConfiguration
        if inMemory {
            configuration = ModelConfiguration(
                schema: schema,
                isStoredInMemoryOnly: true,
                cloudKitDatabase: .none
            )
        } else if let storeURL {
            configuration = ModelConfiguration(
                storeName,
                schema: schema,
                url: storeURL,
                cloudKitDatabase: .none
            )
        } else {
            configuration = ModelConfiguration(
                storeName,
                schema: schema,
                groupContainer: .none,
                cloudKitDatabase: .none
            )
        }
        do {
            return try ModelContainer(for: schema, configurations: [configuration])
        } catch let error as StoreError {
            throw error
        } catch {
            throw StoreError.openFailed(error.localizedDescription)
        }
    }
}
