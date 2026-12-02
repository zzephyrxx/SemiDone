import SemiDoneShared
import SwiftData
import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(\.modelContext) private var modelContext
    @Query private var tasks: [TaskItem]
    @AppStorage(AppPreferences.themeKey) private var themeRaw = AppTheme.light.rawValue
    @AppStorage(AppPreferences.notificationsKey) private var notificationsEnabled = true
    @State private var exporting = false
    @State private var importing = false
    @State private var choosingDirectory = false
    @State private var message: String?
    @State private var directoryPath = AppPreferences.dataDirectoryDisplay

    var body: some View {
        Form {
            Section("主题") {
                Picker("外观", selection: $themeRaw) {
                    ForEach(AppTheme.allCases) { theme in
                        Text(theme.label).tag(theme.rawValue)
                    }
                }
                .pickerStyle(.segmented)
            }
            Section("提醒") {
                Toggle("到期提醒", isOn: $notificationsEnabled)
                    .onChange(of: notificationsEnabled) { _, _ in
                        ReminderScheduler.reschedule(tasks: tasks)
                    }
                Text("开启后，未完成且设了截止日期的待办会在到期时通知。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Section("导入导出") {
                Button("导出待办…") { exporting = true }
                Button("导入待办…") { importing = true }
                Text("导入会替换当前待办。附件文件不会写入导出文件。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Section("数据目录") {
                Text(directoryPath)
                    .font(.caption)
                    .textSelection(.enabled)
                    .foregroundStyle(.secondary)
                HStack {
                    Button("在访达中打开") {
                        if !AppPreferences.revealDataDirectory() {
                            message = "无法打开数据目录。"
                        }
                    }
                    Button("更改…") { choosingDirectory = true }
                    Button("使用沙盒目录") {
                        UserDefaults.standard.set(true, forKey: StorePlacement.revertKey)
                        message = "下次打开应用时，待办数据库会移回应用沙盒。"
                    }
                }
                Text("更改后请重新打开事半。下次启动会把待办数据库移到所选文件夹，并继续使用那里。数据库打开时不能立刻搬家。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                if let locationError = UserDefaults.standard.string(forKey: StorePlacement.locationErrorKey) {
                    Text(locationError)
                        .font(.caption)
                        .foregroundStyle(.red)
                }
            }
            if let message {
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        }
        .formStyle(.grouped)
        .frame(width: 460, height: 420)
        .semidoneTheme()
        .fileExporter(
            isPresented: $exporting,
            document: TaskJSONDocument(data: (try? TaskTransfer.exportData(tasks: tasks)) ?? Data()),
            contentType: .json,
            defaultFilename: "SemiDone-tasks"
        ) { result in
            if case .failure(let error) = result {
                message = error.localizedDescription
            }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            importTasks(result)
        }
        .fileImporter(isPresented: $choosingDirectory, allowedContentTypes: [.folder]) { result in
            chooseDirectory(result)
        }
    }

    private func importTasks(_ result: Result<URL, Error>) {
        switch result {
        case .failure(let error):
            message = error.localizedDescription
        case .success(let url):
            let accessed = url.startAccessingSecurityScopedResource()
            defer { if accessed { url.stopAccessingSecurityScopedResource() } }
            do {
                let data = try Data(contentsOf: url)
                let count = try TaskTransfer.importData(data, into: modelContext)
                ReminderScheduler.reschedule(tasks: tasks)
                message = "已导入 \(count) 条待办。"
            } catch {
                message = error.localizedDescription
            }
        }
    }

    private func chooseDirectory(_ result: Result<URL, Error>) {
        switch result {
        case .failure(let error):
            message = error.localizedDescription
        case .success(let url):
            do {
                try AppPreferences.saveDataDirectory(url)
                UserDefaults.standard.set(false, forKey: StorePlacement.revertKey)
                directoryPath = AppPreferences.dataDirectoryDisplay
                message = "已记住这个文件夹。请重新打开事半，待办数据库会移到这里并继续使用。"
            } catch {
                message = error.localizedDescription
            }
        }
    }
}

struct TaskJSONDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data

    init(data: Data) { self.data = data }

    init(configuration: ReadConfiguration) throws {
        data = configuration.file.regularFileContents ?? Data()
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}
