import Foundation
import SemiDoneShared

/// 把 SwiftData 文件迁到用户选中的文件夹。数据库打开期间不能搬家，所以在下次启动、打开容器之前移动。
enum StorePlacement {
    static let revertKey = "semidone.revertStoreToSandbox"
    static let locationErrorKey = "semidone.storeLocationError"
    private static var keptAccess: URL?

    struct Prepared {
        var url: URL?
        var sandboxStoreToRemove: URL?
    }

    static func prepare() -> Prepared {
        if UserDefaults.standard.bool(forKey: revertKey) {
            restoreSandboxCopy()
            AppPreferences.clearDataDirectory()
            UserDefaults.standard.set(false, forKey: revertKey)
            UserDefaults.standard.removeObject(forKey: locationErrorKey)
            return Prepared(url: nil, sandboxStoreToRemove: nil)
        }
        guard let folder = AppPreferences.resolvedDataDirectory(startAccess: true) else {
            if UserDefaults.standard.data(forKey: AppPreferences.bookmarkKey) != nil {
                UserDefaults.standard.set("无法访问所选文件夹，仍使用应用沙盒。", forKey: locationErrorKey)
            }
            return Prepared(url: nil, sandboxStoreToRemove: nil)
        }
        keptAccess = folder
        let destination = folder.appendingPathComponent("SemiDone.store")
        let sandbox = currentStoreURL()
        var removeSandbox: URL?
        if !FileManager.default.fileExists(atPath: destination.path),
           FileManager.default.fileExists(atPath: sandbox.path) {
            do {
                try copyStore(from: sandbox, to: destination)
                removeSandbox = sandbox
            } catch {
                UserDefaults.standard.set(error.localizedDescription, forKey: locationErrorKey)
                return Prepared(url: nil, sandboxStoreToRemove: nil)
            }
        }
        return Prepared(url: destination, sandboxStoreToRemove: removeSandbox)
    }

    static func noteCustomOpenFailure(_ message: String) {
        UserDefaults.standard.set(message, forKey: locationErrorKey)
    }

    static func noteCustomOpenSuccess() {
        UserDefaults.standard.removeObject(forKey: locationErrorKey)
    }

    static func removeStore(at url: URL) {
        let fm = FileManager.default
        try? fm.removeItem(at: url)
        for suffix in ["-wal", "-shm"] {
            try? fm.removeItem(at: URL(fileURLWithPath: url.path + suffix))
        }
    }

    /// 还没有自定义目录时，把应用沙盒里已有的库复制到 App Group，供小组件读取。
    static func migrateSandboxStoreToGroupIfNeeded() {
        guard let destination = SharedStore.groupStoreURL() else { return }
        let source = sandboxStoreURL()
        let fm = FileManager.default
        guard !fm.fileExists(atPath: destination.path), fm.fileExists(atPath: source.path) else { return }
        try? copyStore(from: source, to: destination)
    }

    static func currentStoreURL() -> URL {
        if let group = SharedStore.groupStoreURL(), FileManager.default.fileExists(atPath: group.path) {
            return group
        }
        return sandboxStoreURL()
    }

    static func sandboxStoreURL() -> URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL.applicationSupportDirectory
        return support.appendingPathComponent("SemiDone.store")
    }

    private static func restoreSandboxCopy() {
        guard let folder = AppPreferences.resolvedDataDirectory(startAccess: true) else { return }
        keptAccess = folder
        let custom = folder.appendingPathComponent("SemiDone.store")
        let sandbox = sandboxStoreURL()
        guard FileManager.default.fileExists(atPath: custom.path) else { return }
        if FileManager.default.fileExists(atPath: sandbox.path) {
            removeStore(at: sandbox)
        }
        try? copyStore(from: custom, to: sandbox)
    }

    static func copyStore(from source: URL, to destination: URL) throws {
        let fm = FileManager.default
        if fm.fileExists(atPath: destination.path) { return }
        try fm.copyItem(at: source, to: destination)
        for suffix in ["-wal", "-shm"] {
            let sidecar = URL(fileURLWithPath: source.path + suffix)
            let target = URL(fileURLWithPath: destination.path + suffix)
            if fm.fileExists(atPath: sidecar.path), !fm.fileExists(atPath: target.path) {
                try fm.copyItem(at: sidecar, to: target)
            }
        }
    }
}
