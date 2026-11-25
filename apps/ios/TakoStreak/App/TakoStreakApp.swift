import SwiftUI
import TakoKit
#if os(iOS)
import UIKit
import UserNotifications
#endif

@main
struct TakoStreakApp: App {
    @State private var model = AppModel()
    #if os(iOS)
    @UIApplicationDelegateAdaptor(NotificationDelegate.self) private var notificationDelegate
    #endif

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .onOpenURL(perform: model.open)
                #if os(iOS)
                .onReceive(NotificationCenter.default.publisher(for: NotificationDelegate.openHabit)) { note in
                    if let url = note.object as? URL {
                        model.open(url)
                        notificationDelegate.pendingURL = nil
                    }
                }
                .task {
                    if let url = notificationDelegate.pendingURL {
                        model.open(url)
                        notificationDelegate.pendingURL = nil
                    }
                }
                #endif
        }
    }
}

#if os(iOS)
@MainActor
final class NotificationDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    static let openHabit = Notification.Name("TakoStreak.openReminderHabit")
    var pendingURL: URL?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        guard let id = response.notification.request.content.userInfo["habitID"] as? Int,
              let url = URL(string: "takostreak://habit/\(id)") else { return }
        await MainActor.run {
            pendingURL = url
            NotificationCenter.default.post(name: Self.openHabit, object: url)
        }
    }
}
#endif
