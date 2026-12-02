import Foundation
import SwiftData

public enum StoreError: LocalizedError, Equatable {
    case missingAppGroup
    case openFailed(String)

    public var errorDescription: String? {
        switch self {
        case .missingAppGroup:
            "需要 App Group「\(SharedStore.appGroupID)」。请在 Xcode 中为 SemiDone、SemiDoneWidget 和 SemiDoneShared 选择同一个开发团队，并确认应用和小组件都启用了该 App Group。"
        case .openFailed(let detail):
            "待办数据无法打开。\(detail)"
        }
    }
}

/// 应用和桌面小组件共用的 SwiftData 存储。文件放在 App Group 容器里，两边打开同一路径。
public enum SharedStore {
    public static let appGroupID = "group.com.semidone.macos"
    public static let storeName = "SemiDone"

    private static let lock = NSLock()
    private static var cached: ModelContainer?

    public static func container() throws -> ModelContainer {
        lock.lock()
        defer { lock.unlock() }
        if let cached { return cached }
        let made = try makeContainer(inMemory: false)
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
        task.completed.toggle()
        try context.save()
    }

    private static func makeContainer(inMemory: Bool) throws -> ModelContainer {
        let schema = Schema([TaskItem.self])
        let configuration: ModelConfiguration
        if inMemory {
            configuration = ModelConfiguration(
                schema: schema,
                isStoredInMemoryOnly: true,
                cloudKitDatabase: .none
            )
        } else {
            let url = try storeURL()
            configuration = ModelConfiguration(
                storeName,
                schema: schema,
                url: url,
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

    private static func storeURL() throws -> URL {
        guard let root = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: appGroupID
        ) else {
            throw StoreError.missingAppGroup
        }
        let folder = root.appending(path: "Library/Application Support", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: "\(storeName).store")
    }
}
