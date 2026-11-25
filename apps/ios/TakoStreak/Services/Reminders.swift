import Foundation
import TakoKit
import UserNotifications

enum ReminderPermission: Sendable { case notDetermined, denied, allowed }

@MainActor
enum Reminders {
    private static let center = UNUserNotificationCenter.current()
    private static var operation: Task<Void, Never>?

    static func authorizationStatus() async -> ReminderPermission {
        switch await center.notificationSettings().authorizationStatus {
        case .notDetermined: .notDetermined
        case .authorized, .provisional, .ephemeral: .allowed
        default: .denied
        }
    }

    static func requestPermission() async -> Bool {
        (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
    }

    static func schedule(for habits: [Habit], timeZone: TimeZone = .current) async {
        guard !Task.isCancelled else { return }
        let previous = operation
        previous?.cancel()
        let next = Task {
            await previous?.value
            guard !Task.isCancelled else { return }
            await replaceSchedule(for: habits, timeZone: timeZone)
        }
        operation = next
        await next.value
    }

    private static func replaceSchedule(for habits: [Habit], timeZone: TimeZone) async {
        let allowed = await authorizationStatus() == .allowed
        guard !Task.isCancelled else { return }
        center.removeAllPendingNotificationRequests()
        guard allowed else { return }

        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let now = Date()
        let today = Days.day(of: now, in: timeZone)
        let daysUntilMonday = 7 - (Days.weekday(today) + 6) % 7
        let nextMonday = Days.shift(today, by: daysUntilMonday)

        let upcoming = habits.flatMap { habit -> [(date: Date, request: UNNotificationRequest)] in
            guard !habit.archived, let time = habit.reminderTime else { return [] }
            let parts = time.split(separator: ":").compactMap { Int($0) }
            guard parts.count == 2, (0..<24).contains(parts[0]), (0..<60).contains(parts[1]) else { return [] }

            return (0..<7).compactMap { offset in
                let day = Days.shift(today, by: offset)
                guard shouldRemind(habit, on: day, today: today, nextMonday: nextMonday),
                      let date = calendar.date(byAdding: .day, value: offset, to: now),
                      let when = calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: date),
                      when > now else { return nil }

                let content = UNMutableNotificationContent()
                content.title = habit.pet.name
                content.body = TakoLines.reminder(habit.pet.personality, habit: habit.name)
                content.sound = .default
                content.threadIdentifier = "habit-\(habit.id)"
                content.userInfo = ["habitID": habit.id]

                var components = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: when)
                components.calendar = calendar
                components.timeZone = timeZone
                let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
                let request = UNNotificationRequest(identifier: "tako-\(habit.id)-\(day)", content: content, trigger: trigger)
                return (when, request)
            }
        }

        // iOS keeps at most 64 pending local notifications per app.
        for entry in upcoming.sorted(by: { $0.date < $1.date }).prefix(64) {
            guard !Task.isCancelled else { return }
            try? await center.add(entry.request)
        }
    }

    static func cancelAll() {
        let previous = operation
        previous?.cancel()
        center.removeAllPendingNotificationRequests()
        center.removeAllDeliveredNotifications()
        operation = Task {
            // An in-flight add may finish after signing out.
            await previous?.value
            center.removeAllPendingNotificationRequests()
        }
    }

    private static func shouldRemind(_ habit: Habit, on day: String, today: String, nextMonday: String) -> Bool {
        if day == habit.today.day { return habit.today.scheduled && !habit.today.done }
        switch habit.schedule.kind {
        case .daily: return true
        case .weekdays: return habit.schedule.days.contains(Days.weekday(day))
        case .weekly:
            if day < nextMonday, habit.today.day == today, let week = habit.week {
                return week.done < week.target
            }
            return true
        }
    }
}
