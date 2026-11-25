import SwiftUI
import TakoKit

struct HabitCard: View {
    let habit: Habit
    let store: HabitStore

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 14) {
                NavigationLink(value: HabitDestination.detail(habit.id)) {
                    HStack(spacing: 12) {
                        TakoView(habit: habit, cheer: habit.today.done ? 1 : 0, interactive: false)
                            .frame(width: 68)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(habit.emoji) \(habit.name)")
                                .font(Theme.body(20, relativeTo: .title3).weight(.semibold))
                                .foregroundStyle(Theme.text)
                            Text("\(habit.scheduleDescription) · Level \(habit.pet.level)")
                                .font(Theme.body(13, relativeTo: .footnote))
                                .foregroundStyle(Theme.textMuted)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.textMuted)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint("Opens habit details")

                Text("\(habit.pet.name): \(habit.line)")
                    .font(Theme.body(15, relativeTo: .subheadline))
                    .foregroundStyle(Theme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                streaks

                HabitCheckIns(habit: habit, store: store)
            }
        }
    }

    private var streaks: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) { streakLabels }
            VStack(alignment: .leading, spacing: 6) { streakLabels }
        }
        .font(Theme.body(13, relativeTo: .footnote).weight(.medium))
        .foregroundStyle(Theme.textSecondary)
    }

    @ViewBuilder private var streakLabels: some View {
        Label(unitLabel(habit.streakUnit, habit.streak), systemImage: "flame")
            .accessibilityLabel("Current streak, \(unitLabel(habit.streakUnit, habit.streak))")
        if habit.freezes > 0 {
            Label("\(habit.freezes)", systemImage: "snowflake")
                .accessibilityLabel("\(habit.freezes) streak freezes")
        }
        if let week = habit.week {
            Text("\(week.done) of \(week.target) this week")
        }
        if let share = habit.share {
            Label(unitLabel(share.unit, share.streak), systemImage: "person.2")
                .accessibilityLabel("Shared streak, \(unitLabel(share.unit, share.streak))")
        }
    }
}
