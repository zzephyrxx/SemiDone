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

/// 默认同一个 App Group 里的 SwiftData 文件，应用和桌面小组件都能打开。
/// 描述文件没有授予 App Group 时退回本进程自己的沙盒容器。
public enum SharedStore {
    public static let appGroupID = "group.com.semidone.macos"
    public static let storeName = "SemiDone"

    public static func groupStoreURL() -> URL? {
        guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID) else {
            return nil
        }
        let folder = root.appending(path: "Library/Application Support", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: "\(storeName).store")
    }

    private static let lock = NSLock()
    private static var cached: ModelContainer?

    public static func container() throws -> ModelContainer {
        try container(at: nil)
    }

    /// `storeURL` 有值时打开该文件。否则优先打开 App Group 里的同一份库。
    public static func container(at storeURL: URL? = nil, shareWithWidget: Bool = true) throws -> ModelContainer {
        lock.lock()
        defer { lock.unlock() }
        if let cached { return cached }
        let made = try makeContainer(inMemory: false, storeURL: storeURL, shareWithWidget: shareWithWidget)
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

    private static func makeContainer(inMemory: Bool, storeURL: URL? = nil, shareWithWidget: Bool = true) throws -> ModelContainer {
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
        } else if shareWithWidget, let groupURL = groupStoreURL() {
            configuration = ModelConfiguration(
                storeName,
                schema: schema,
                url: groupURL,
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
