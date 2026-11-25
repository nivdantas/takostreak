import AppIntents

struct TakoShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CheckInHabit(),
            phrases: [
                "Check in \(\.$habit) with \(.applicationName)",
                "Complete \(\.$habit) in \(.applicationName)",
                "Check in a habit with \(.applicationName)",
            ],
            shortTitle: "Check in a habit",
            systemImageName: "checkmark.circle"
        )
    }
}
