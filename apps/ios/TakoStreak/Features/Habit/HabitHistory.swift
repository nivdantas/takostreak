import Charts
import SwiftUI
import TakoKit

struct HabitMilestones: View {
    let habit: Habit

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Eyebrow("Milestones")
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100))], alignment: .leading, spacing: 8) {
                    ForEach(habit.milestones, id: \.threshold) { milestone in
                        let label = unitLabel(habit.streakUnit, milestone.threshold)
                        Label(label, systemImage: milestone.reached ? "rosette" : "lock")
                            .font(Theme.body(14, relativeTo: .footnote))
                            .foregroundStyle(milestone.reached ? Theme.text : Theme.textMuted)
                            .frame(maxWidth: .infinity, minHeight: 45, alignment: .leading)
                            .padding(.horizontal, 8)
                            .background(milestone.reached ? Theme.tint : Theme.surface, in: RoundedRectangle(cornerRadius: 9))
                            .accessibilityValue(milestone.reached ? "Earned" : "Locked")
                    }
                }
            }
        }
    }
}

struct HabitHistory: View {
    let days: [DayState]
    let color: String

    private let statuses: [DayStatus] = [.done, .partial, .frozen, .missed, .off]

    private var weeks: [[DayState?]] {
        let lastYear = Array(days.suffix(365))
        guard let first = lastYear.first else { return [] }
        let leading = (Days.weekday(first.day) + 6) % 7
        let cells = Array(repeating: nil as DayState?, count: leading) + lastYear.map(Optional.some)
        return stride(from: 0, to: cells.count, by: 7).map {
            Array(cells[$0..<min($0 + 7, cells.count)])
        }
    }

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 10) {
                Eyebrow("Past year")
                if let first = days.suffix(365).first, let last = days.last {
                    Text("\(Days.shortLabel(first.day)) – \(Days.shortLabel(last.day))")
                        .font(Theme.body(14, relativeTo: .footnote))
                        .foregroundStyle(Theme.textSecondary)
                }
                ScrollView(.horizontal) {
                    LazyHStack(alignment: .top, spacing: 4) {
                        ForEach(Array(weeks.enumerated()), id: \.offset) { index, week in
                            VStack(spacing: 4) {
                                monthLabel(week, first: index == 0)
                                ForEach(Array(week.enumerated()), id: \.offset) { _, state in
                                    RoundedRectangle(cornerRadius: 3)
                                        .fill(state?.status.color(for: color) ?? .clear)
                                        .frame(width: 15, height: 15)
                                        .accessibilityLabel(state.map { "\(Days.longLabel($0.day)), \($0.status.displayLabel)" } ?? "")
                                        .accessibilityHidden(state == nil)
                                }
                            }
                        }
                    }
                    .padding(.bottom, 8)
                }
                .defaultScrollAnchor(.trailing)
                .accessibilityLabel("Daily check-in history")
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 105), alignment: .leading)], alignment: .leading) {
                    ForEach(statuses, id: \.self) { status in
                        HStack(spacing: 5) {
                            RoundedRectangle(cornerRadius: 2)
                                .fill(status.color(for: color))
                                .frame(width: 9, height: 9)
                            Text(status == .off ? "Off / pending" : status.displayLabel)
                                .font(Theme.body(12, relativeTo: .caption))
                                .foregroundStyle(Theme.textMuted)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func monthLabel(_ week: [DayState?], first: Bool) -> some View {
        let days = week.compactMap { $0 }
        let start = days.first(where: { $0.day.hasSuffix("-01") }) ?? (first ? days.first : nil)
        return Color.clear
            .frame(width: 15, height: 13)
            .overlay(alignment: .topLeading) {
                if let day = start, let date = Days.date(day.day) {
                    Text(date.formatted(Date.FormatStyle(timeZone: .gmt).month(.abbreviated)))
                        .font(.system(size: 10))
                        .foregroundStyle(Theme.textMuted)
                        .fixedSize()
                }
            }
            .accessibilityHidden(true)
    }
}

struct HabitWeeklyChart: View {
    let weeks: [WeekStat]

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 10) {
                Eyebrow("Days done per week")
                Chart(weeks, id: \.start) { week in
                    BarMark(
                        x: .value("Week of", week.start),
                        y: .value("Days done", week.done)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 3))
                    .foregroundStyle(Theme.accent)
                    .accessibilityLabel("Week of \(Days.shortLabel(week.start))")
                    .accessibilityValue("\(week.done) days")
                }
                .chartYScale(domain: 0...7)
                .chartYAxis {
                    AxisMarks(values: [0, 2, 4, 7])
                }
                .chartXAxis {
                    let labels = stride(from: 0, to: weeks.count, by: 4).map { weeks[$0].start }
                    AxisMarks(values: labels) { value in
                        if let day = value.as(String.self) {
                            AxisValueLabel(Days.shortLabel(day))
                        }
                    }
                }
                .frame(height: 130)
                .accessibilityLabel("Days done per week, last twelve weeks")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
