import Foundation
import SemiDoneShared
import UserNotifications

enum ReminderScheduler {
    static func reschedule(tasks: [TaskItem]) {
        let enabled = AppPreferences.notificationsEnabled
        let upcoming = tasks.compactMap { task -> (UUID, String, Date)? in
            guard !task.completed, let dueDate = task.dueDate, dueDate > Date() else { return nil }
            return (task.uuid, task.title, dueDate)
        }
        Task {
            let center = UNUserNotificationCenter.current()
            guard enabled else {
                center.removeAllPendingNotificationRequests()
                return
            }
            let settings = await center.notificationSettings()
            if settings.authorizationStatus == .notDetermined {
                _ = try? await center.requestAuthorization(options: [.alert, .sound])
            }
            let fresh = await center.notificationSettings()
            guard fresh.authorizationStatus == .authorized || fresh.authorizationStatus == .provisional else {
                return
            }
            center.removeAllPendingNotificationRequests()
            for (id, title, dueDate) in upcoming {
                let content = UNMutableNotificationContent()
                content.title = "待办提醒"
                content.body = title
                let components = Calendar.current.dateComponents(
                    [.year, .month, .day, .hour, .minute],
                    from: dueDate
                )
                let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
                let request = UNNotificationRequest(identifier: id.uuidString, content: content, trigger: trigger)
                try? await center.add(request)
            }
        }
    }
}
