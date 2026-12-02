import Foundation

enum AttachmentFiles {
    static func directory() throws -> URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL.applicationSupportDirectory
        let folder = base.appending(path: "Attachments", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder
    }

    static func importFile(from source: URL) throws -> (name: String, storedName: String, byteSize: Int) {
        let accessed = source.startAccessingSecurityScopedResource()
        defer { if accessed { source.stopAccessingSecurityScopedResource() } }
        let ext = source.pathExtension
        let storedName = ext.isEmpty ? UUID().uuidString : "\(UUID().uuidString).\(ext)"
        let destination = try directory().appending(path: storedName)
        try FileManager.default.copyItem(at: source, to: destination)
        let size = (try? destination.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        return (source.lastPathComponent, storedName, size)
    }

    static func url(storedName: String) -> URL? {
        guard let folder = try? directory() else { return nil }
        let url = folder.appending(path: storedName)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    static func remove(storedName: String) {
        guard let url = url(storedName: storedName) else { return }
        try? FileManager.default.removeItem(at: url)
    }
}
