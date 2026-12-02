import SemiDoneShared
import SwiftData
import SwiftUI

@main
struct SemiDoneApp: App {
    private let container: ModelContainer?
    private let launchError: String?

    init() {
        do {
            container = try SharedStore.container()
            launchError = nil
        } catch {
            container = nil
            launchError = error.localizedDescription
        }
    }

    var body: some Scene {
        WindowGroup {
            if let container {
                ContentView()
                    .modelContainer(container)
            } else {
                StoreUnavailableView(message: launchError ?? "待办数据无法打开。")
            }
        }
        .defaultSize(width: 820, height: 560)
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
