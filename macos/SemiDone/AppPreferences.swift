import AppKit
import Foundation

enum AppPreferences {
    static let themeKey = "semidone.theme"
    static let notificationsKey = "semidone.notifications"
    static let bookmarkKey = "semidone.dataDirectoryBookmark"

    static var notificationsEnabled: Bool {
        if UserDefaults.standard.object(forKey: notificationsKey) == nil { return true }
        return UserDefaults.standard.bool(forKey: notificationsKey)
    }

    static var dataDirectoryDisplay: String {
        if let url = resolvedDataDirectory(startAccess: false) {
            return url.path
        }
        return sandboxSupportDirectory()?.path ?? "应用沙盒"
    }

    static func saveDataDirectory(_ url: URL) throws {
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        let bookmark = try url.bookmarkData(options: .withSecurityScope, includingResourceValuesForKeys: nil, relativeTo: nil)
        UserDefaults.standard.set(bookmark, forKey: bookmarkKey)
    }

    static func clearDataDirectory() {
        UserDefaults.standard.removeObject(forKey: bookmarkKey)
    }

    @discardableResult
    static func revealDataDirectory() -> Bool {
        let url = resolvedDataDirectory(startAccess: true) ?? sandboxSupportDirectory()
        guard let url else { return false }
        return NSWorkspace.shared.open(url)
    }

    static func resolvedDataDirectory(startAccess: Bool) -> URL? {
        guard let bookmark = UserDefaults.standard.data(forKey: bookmarkKey) else { return nil }
        var stale = false
        guard let url = try? URL(
            resolvingBookmarkData: bookmark,
            options: .withSecurityScope,
            relativeTo: nil,
            bookmarkDataIsStale: &stale
        ) else { return nil }
        if stale {
            try? saveDataDirectory(url)
        }
        if startAccess, !url.startAccessingSecurityScopedResource() {
            return nil
        }
        return url
    }

    private static func sandboxSupportDirectory() -> URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
    }
}
