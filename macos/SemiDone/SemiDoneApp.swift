import AppKit
import SemiDoneShared
import SwiftData
import SwiftUI

@main
struct SemiDoneApp: App {
    private let container: ModelContainer?
    private let launchError: String?

    init() {
        do {
            let placement = StorePlacement.prepare()
            if placement.url == nil {
                StorePlacement.migrateSandboxStoreToGroupIfNeeded()
            }
            if let storeURL = placement.url {
                do {
                    container = try SharedStore.container(at: storeURL)
                    if let sandboxStore = placement.sandboxStoreToRemove {
                        StorePlacement.removeStore(at: sandboxStore)
                    }
                    StorePlacement.noteCustomOpenSuccess()
                } catch {
                    StorePlacement.noteCustomOpenFailure(error.localizedDescription)
                    container = try SharedStore.container(shareWithWidget: false)
                }
            } else {
                do {
                    container = try SharedStore.container()
                } catch {
                    container = try SharedStore.container(shareWithWidget: false)
                }
            }
            launchError = nil
        } catch {
            container = nil
            launchError = error.localizedDescription
        }
    }

    var body: some Scene {
        WindowGroup(id: "main") {
            root.semidoneTheme()
        }
        .defaultSize(width: 820, height: 560)

        Window("设置", id: "settings") {
            settingsRoot.semidoneTheme()
        }
        .defaultSize(width: 480, height: 460)

        MenuBarExtra("事半", systemImage: "checklist") {
            menuRoot
        }
        .menuBarExtraStyle(.menu)
    }

    @ViewBuilder
    private var root: some View {
        if let container {
            ContentView()
                .modelContainer(container)
        } else {
            StoreUnavailableView(message: launchError ?? "待办数据无法打开。")
        }
    }

    @ViewBuilder
    private var settingsRoot: some View {
        if let container {
            SettingsView()
                .modelContainer(container)
        } else {
            StoreUnavailableView(message: launchError ?? "待办数据无法打开。")
        }
    }

    @ViewBuilder
    private var menuRoot: some View {
        if let container {
            MenuBarTasks()
                .modelContainer(container)
        } else {
            Button("打开事半") { }
        }
    }
}

private struct MenuBarTasks: View {
    @Environment(\.openWindow) private var openWindow
    @Query(sort: \TaskItem.createdAt, order: .reverse) private var tasks: [TaskItem]

    private var pending: [TaskItem] {
        tasks.filter { !$0.completed }
    }

    var body: some View {
        Button("打开事半") { openWindow(id: "main") }
        Button("设置") { openWindow(id: "settings") }
        Button("在访达中打开数据目录") { _ = AppPreferences.revealDataDirectory() }
        Divider()
        if pending.isEmpty {
            Text("没有未完成的待办")
        } else {
            Text("未完成 \(pending.count)")
            ForEach(pending.prefix(6)) { task in
                Button(task.title) { openWindow(id: "main") }
            }
        }
        Divider()
        Button("退出") { NSApplication.shared.terminate(nil) }
    }
}

struct StoreUnavailableView: View {
    let message: String

    var body: some View {
        ContentUnavailableView(
            "无法打开待办",
            systemImage: "externaldrive.badge.exclamationmark",
            description: Text(message)
        )
        .frame(minWidth: 420, minHeight: 280)
        .padding(24)
    }
}
