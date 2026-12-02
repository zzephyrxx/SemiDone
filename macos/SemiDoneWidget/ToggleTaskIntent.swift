import AppIntents
import Foundation
import SemiDoneShared
import WidgetKit

struct ToggleTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "切换完成"
    static var description: IntentDescription? {
        IntentDescription("勾选或取消勾选一条待办。")
    }

    @Parameter(title: "任务")
    var taskID: String

    init() {
        taskID = ""
    }

    init(taskID: UUID) {
        self.taskID = taskID.uuidString
    }

    func perform() async throws -> some IntentResult {
        if let uuid = UUID(uuidString: taskID) {
            try SharedStore.toggleCompleted(uuid: uuid)
        }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
