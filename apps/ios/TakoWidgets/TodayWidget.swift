import SwiftUI
import TakoKit
import WidgetKit

@main
struct TakoWidgets: WidgetBundle {
    var body: some Widget { TodayWidget() }
}

private struct TodayWidget: Widget {
    private var families: [WidgetFamily] {
        #if os(iOS)
        [.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular]
        #else
        [.systemSmall, .systemMedium]
        #endif
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TakoToday", provider: TodayProvider()) { entry in
            TodayWidgetView(entry: entry)
        }
        .configurationDisplayName("Today with Tako")
        .description("See today's habits and check in with your Tako.")
        .supportedFamilies(families)
    }
}

private struct TodayEntry: TimelineEntry {
    enum Content {
        case preview, signedOut, needsRefresh, today(Snapshot, accountID: String)
    }

    var date: Date = .now
    var content: Content
}

private struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry { TodayEntry(content: .preview) }

    func getSnapshot(in context: Context, completion: @escaping @Sendable (TodayEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : entry(for: CompanionAccount.current()))
    }

    func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<TodayEntry>) -> Void) {
        Task {
            let account = CompanionAccount.current()
            if let account, account.snapshot.map({ $0.isStale || $0.savedAt.timeIntervalSinceNow < -180 }) ?? true {
                _ = await account.refresh()
            }

            let current = entry(for: account)
            let nextRefresh = current.date.addingTimeInterval(3_600)
            var entries = [current]
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = account?.snapshot?.timeZone ?? .current
            if case .today = current.content, let midnight = calendar.dateInterval(of: .day, for: current.date)?.end {
                entries.append(TodayEntry(date: midnight, content: .needsRefresh))
                completion(Timeline(entries: entries, policy: .after(min(nextRefresh, midnight))))
            } else {
                completion(Timeline(entries: entries, policy: .after(nextRefresh)))
            }
        }
    }

    private func entry(for account: CompanionAccount?) -> TodayEntry {
        guard let account, account.isCurrent else { return TodayEntry(content: .signedOut) }
        guard let snapshot = account.snapshot, !snapshot.isStale else { return TodayEntry(content: .needsRefresh) }
        return TodayEntry(content: .today(snapshot, accountID: account.cache.identifier))
    }
}

private struct TodayWidgetView: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.widgetFamily) private var family

    let entry: TodayEntry
    private let todayURL = URL(string: "takostreak://today")!

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .containerBackground(for: .widget) {
                if colorScheme == .dark {
                    Color(red: 0.18, green: 0.02, blue: 0)
                } else {
                    Color(red: 0.94, green: 0.93, blue: 0.92)
                }
            }
    }

    @ViewBuilder private var content: some View {
        switch entry.content {
        case let .today(snapshot, accountID):
            let habits = snapshot.dueToday
            let next = habits.first { !$0.today.done }
            let completed = habits.filter(\.today.done).count
            today(habits: habits, next: next, completed: completed, accountID: accountID)
        case .preview:
            empty("Two habits complete", icon: "checkmark.circle.fill")
        case .signedOut:
            empty("Sign in to TakoStreak", icon: "person.crop.circle")
        case .needsRefresh:
            empty("Open TakoStreak to refresh", icon: "arrow.clockwise.circle")
        }
    }

    @ViewBuilder private func today(habits: [Habit], next: Habit?, completed: Int, accountID: String) -> some View {
        #if os(iOS)
        if family == .accessoryCircular || family == .accessoryRectangular {
            lockScreen(next: next, completed: completed, total: habits.count, accountID: accountID)
        } else {
            homeScreen(habits: habits, next: next, completed: completed, accountID: accountID)
        }
        #else
        homeScreen(habits: habits, next: next, completed: completed, accountID: accountID)
        #endif
    }

    private func homeScreen(habits: [Habit], next: Habit?, completed: Int, accountID: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Today").font(.headline)
                    Text(habits.isEmpty ? "No habits due" : "\(completed) of \(habits.count) complete")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .contentTransition(.numericText())
                        .privacySensitive()
                }
                Spacer(minLength: 0)
                WidgetTako(pet: (next ?? habits.first)?.pet, happy: next == nil)
                    .frame(width: 45, height: 38)
            }
            Spacer(minLength: 4)
            if family == .systemMedium {
                ForEach(Array((habits.filter { !$0.today.done } + habits.filter(\.today.done)).prefix(2))) { habit in
                    habitRow(habit, accountID: accountID)
                }
            } else if let habit = next ?? habits.first {
                habitRow(habit, accountID: accountID)
            }
        }
        .widgetURL(next.map { habitURL($0.id) } ?? todayURL)
    }

    private func habitRow(_ habit: Habit, accountID: String) -> some View {
        HStack(spacing: 6) {
            Link(destination: habitURL(habit.id)) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(habit.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                    if family == .systemSmall {
                        Text("\(habit.streak) \(unitLabel(habit.streakUnit, habit.streak)) in a row")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if habit.today.done {
                Image(systemName: "checkmark.circle.fill")
                    .foregroundStyle(.secondary)
                    .accessibilityLabel("Complete")
            } else {
                checkInButton(habit, accountID: accountID)
            }
        }
        .privacySensitive()
    }

    #if os(iOS)
    @ViewBuilder private func lockScreen(next: Habit?, completed: Int, total: Int, accountID: String) -> some View {
        if family == .accessoryCircular {
            ZStack {
                AccessoryWidgetBackground()
                if let next {
                    checkInButton(next, accountID: accountID, showsTako: true)
                } else {
                    WidgetTako(pet: nil, happy: true).padding(9)
                }
            }
            .widgetURL(todayURL)
        } else {
            HStack(spacing: 4) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(next.map { $0.name } ?? "TakoStreak").font(.headline).lineLimit(1)
                    Text(total == 0 ? "No habits due" : "\(completed) of \(total) complete")
                        .font(.caption)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                if let next { checkInButton(next, accountID: accountID) }
            }
            .privacySensitive()
            .widgetURL(next.map { habitURL($0.id) } ?? todayURL)
        }
    }
    #endif

    private func checkInButton(_ habit: Habit, accountID: String, showsTako: Bool = false) -> some View {
        let entity = CheckInHabitEntity(habit, accountID: accountID)
        return Button(intent: CheckInHabit(habit: entity)) {
            if showsTako {
                WidgetTako(pet: habit.pet, happy: false)
                    .padding(6)
                    .overlay(alignment: .bottomTrailing) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.caption2)
                            .padding(6)
                    }
            } else {
                Image(systemName: "checkmark.circle")
                    .font(.title2)
                    .frame(minWidth: 30, minHeight: 30)
                    .widgetAccentable()
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Check in \(habit.name)")
        .privacySensitive()
    }

    @ViewBuilder private func empty(_ label: String, icon: String) -> some View {
        #if os(iOS)
        if family == .accessoryCircular {
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: icon).font(.title2)
            }
            .accessibilityLabel(label)
            .widgetURL(todayURL)
        } else {
            emptyLabel(label, icon: icon)
        }
        #else
        emptyLabel(label, icon: icon)
        #endif
    }

    private func emptyLabel(_ label: String, icon: String) -> some View {
        Label(label, systemImage: icon)
            .font(.caption.weight(.medium))
            .lineLimit(2)
        .widgetURL(todayURL)
    }

    private func habitURL(_ id: Int) -> URL { URL(string: "takostreak://habit/\(id)")! }
}
