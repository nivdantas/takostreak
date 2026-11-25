import SwiftUI
import TakoKit

struct HabitCheckIns: View {
    let habit: Habit
    let store: HabitStore
    var notes: [String: String]?
    var onSave: ((String, String?) async -> Void)?

    @State private var editingDay: EditableDay?
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            weekStrip
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { controls }
                VStack(alignment: .leading, spacing: 10) { controls }
            }
            if let error {
                Text(error)
                    .font(Theme.body(13, relativeTo: .footnote))
                    .foregroundStyle(Theme.danger)
            }
        }
        .disabled(saving)
        .sheet(item: $editingDay) { item in
            HabitDayEditor(habit: habit, store: store, day: item.state, note: item.note, onSave: onSave)
        }
    }

    private var weekStrip: some View {
        HStack(spacing: 3) {
            ForEach(Array(habit.days.suffix(7)), id: \.day) { day in
                if isEditable(day.day) {
                    Button {
                        present(day)
                    } label: {
                        weekTile(day, editable: true)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(dayLabel(day))
                    .accessibilityHint("Edits this day's check-in")
                } else {
                    weekTile(day, editable: false)
                        .accessibilityLabel(dayLabel(day))
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Last seven days")
    }

    private func weekTile(_ day: DayState, editable: Bool) -> some View {
        VStack(spacing: 4) {
            RoundedRectangle(cornerRadius: 3)
                .fill(day.status.color(for: habit.pet.color))
                .frame(height: 8)
            Text(Days.initial(day.day))
                .font(Theme.mono(12, relativeTo: .caption))
                .foregroundStyle(editable ? Theme.text : Theme.textMuted)
                .fontWeight(day.day == habit.today.day ? .semibold : .regular)
        }
        .padding(.horizontal, 2)
        .frame(maxWidth: .infinity, minHeight: 44)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
    }

    private func dayLabel(_ day: DayState) -> String {
        "\(Days.longLabel(day.day)), \(day.status.displayLabel)"
    }

    @ViewBuilder private var controls: some View {
        if habit.isCounted {
            HStack(spacing: 9) {
                countButton(delta: -1)
                VStack(spacing: 2) {
                    Text("\(habit.today.count) / \(habit.goal)")
                        .font(Theme.body(17, relativeTo: .headline).monospacedDigit().weight(.semibold))
                    if !habit.unit.isEmpty {
                        Text(habit.unit)
                            .font(Theme.body(12, relativeTo: .caption))
                            .foregroundStyle(Theme.textMuted)
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(habit.today.count) of \(habit.goal) \(habit.unit)")
                .foregroundStyle(Theme.text)
                countButton(delta: 1)
            }
        } else {
            Button {
                apply(APIClient.Progress(count: habit.today.done ? 0 : habit.goal))
            } label: {
                Label(
                    habit.today.done ? "Done" : habit.today.scheduled ? "Check in" : "Bonus check-in",
                    systemImage: habit.today.done ? "checkmark" : "plus"
                )
            }
            .buttonStyle(TakoButtonStyle(kind: habit.today.done ? .outline : .primary))
            .accessibilityHint(habit.today.done ? "Undo today's check-in" : "Mark today as done")
        }

        if let today = habit.days.last(where: { $0.day == habit.today.day }) {
            Button {
                present(today)
            } label: {
                Label(habit.today.note.isEmpty ? "Add note" : "Edit note", systemImage: "square.and.pencil")
                    .font(Theme.body(14, relativeTo: .footnote))
                    .frame(minHeight: 44)
                    .foregroundStyle(Theme.textSecondary)
            }
            .buttonStyle(.plain)
        }
    }

    private func countButton(delta: Int) -> some View {
        let nextCount = habit.today.count + delta
        return Button {
            apply(APIClient.Progress(count: nextCount))
        } label: {
            Image(systemName: delta < 0 ? "minus" : "plus")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Theme.text)
                .frame(width: 44, height: 44)
                .background(Theme.surface, in: Circle())
                .overlay(Circle().strokeBorder(Theme.line))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(delta < 0 ? "Decrease today's count" : "Increase today's count")
        .disabled(!(0...10_000).contains(nextCount))
        .opacity((0...10_000).contains(nextCount) ? 1 : 0.45)
    }

    private func isEditable(_ day: String) -> Bool {
        day >= Days.shift(habit.today.day, by: -2) && day <= habit.today.day
    }

    private func present(_ day: DayState) {
        let note = day.day == habit.today.day ? habit.today.note : notes.map { $0[day.day] ?? "" }
        editingDay = EditableDay(state: day, note: note)
    }

    private func apply(_ progress: APIClient.Progress) {
        guard !saving else { return }
        saving = true
        error = nil
        Task {
            defer { saving = false }
            if await store.checkIn(habit, day: habit.today.day, progress) {
                await onSave?(habit.today.day, progress.note)
            } else {
                error = store.message ?? "Couldn't save the check-in."
            }
        }
    }

    private struct EditableDay: Identifiable {
        let state: DayState
        let note: String?
        var id: String { state.day }
    }
}

private struct HabitDayEditor: View {
    @Environment(\.dismiss) private var dismiss

    let habit: Habit
    let store: HabitStore
    let day: DayState
    let onSave: ((String, String?) async -> Void)?

    @State private var count: String
    @State private var done: Bool
    @State private var note: String
    @State private var originalNote: String?
    @State private var fetchingNote = false
    @State private var saving = false
    @State private var error: String?

    init(
        habit: Habit,
        store: HabitStore,
        day: DayState,
        note: String?,
        onSave: ((String, String?) async -> Void)?
    ) {
        self.habit = habit
        self.store = store
        self.day = day
        self.onSave = onSave
        _count = State(initialValue: String(day.count))
        _done = State(initialValue: day.status == .done)
        _note = State(initialValue: note ?? "")
        _originalNote = State(initialValue: note)
        _fetchingNote = State(initialValue: note == nil)
    }

    private var isValid: Bool {
        guard note.utf16.count <= 280 else { return false }
        return !habit.isCounted || parsedCount != nil
    }

    private var parsedCount: Int? {
        guard let count = Int(count), (0...10_000).contains(count) else { return nil }
        return count
    }

    private var progress: APIClient.Progress {
        let count: Int?
        if habit.isCounted {
            count = parsedCount == day.count ? nil : parsedCount
        } else if done != (day.status == .done) {
            count = done ? habit.goal : 0
        } else {
            count = nil
        }
        let note = note.trimmingCharacters(in: .whitespacesAndNewlines)
        return APIClient.Progress(count: count, note: originalNote != nil && note != originalNote ? note : nil)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(Days.longLabel(day.day)) {
                    if habit.isCounted {
                        LabeledContent(habit.unit.isEmpty ? "Count" : habit.unit) {
                            TextField("Count", text: $count)
                                .numberField()
                                .multilineTextAlignment(.trailing)
                        }
                        if parsedCount == nil {
                            Text("Enter a whole number from 0 to 10,000.")
                                .foregroundStyle(Theme.danger)
                        }
                    } else {
                        Toggle("Checked in", isOn: $done)
                    }
                }
                Section {
                    if originalNote != nil {
                        TextField("Add a note", text: $note, axis: .vertical)
                            .lineLimit(3...7)
                        Text("\(note.utf16.count) / 280")
                            .font(.caption)
                            .foregroundStyle(note.utf16.count > 280 ? Theme.danger : Theme.textMuted)
                    } else if fetchingNote {
                        ProgressView("Loading note…")
                    } else {
                        Text("Connect to load this day's note.")
                            .foregroundStyle(Theme.textSecondary)
                    }
                } header: {
                    Text("Note")
                }
                if let error {
                    Text(error).foregroundStyle(Theme.danger)
                }
            }
            .dismissKeyboardOnScroll()
            .navigationTitle(habit.name)
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .leading) {
                    Button("Cancel") { dismiss() }
                        .disabled(saving)
                }
                ToolbarItem(placement: .trailing) {
                    Button("Save", action: save)
                        .fontWeight(.semibold)
                        .disabled(saving || !isValid || (progress.count == nil && progress.note == nil))
                }
            }
            .disabled(saving)
            .task { await loadNote() }
        }
        .interactiveDismissDisabled(saving)
    }

    private func loadNote() async {
        guard originalNote == nil else { return }
        defer { fetchingNote = false }
        do {
            let detail = try await store.client.habit(habit.id)
            let value = detail.notes.first(where: { $0.day == day.day })?.note ?? ""
            originalNote = value
            note = value
        } catch APIError.signedOut {
            await store.refresh()
        } catch {
            // A count can still be corrected offline without replacing its note.
        }
    }

    private func save() {
        guard !saving else { return }
        let progress = progress
        error = nil
        saving = true
        Task {
            defer { saving = false }
            if await store.checkIn(habit, day: day.day, progress) {
                await onSave?(day.day, progress.note)
                dismiss()
            } else {
                error = store.message ?? "Couldn't save the check-in."
            }
        }
    }
}

extension DayStatus {
    var displayLabel: String {
        switch self {
        case .done: "Done"
        case .partial: "Partly done"
        case .missed: "Missed"
        case .frozen: "Covered by a freeze"
        case .off: "Day off"
        case .pending: "To do"
        }
    }

    func color(for skin: String) -> Color {
        switch self {
        case .done: Theme.skin(skin)
        case .partial: Theme.skin(skin).opacity(0.45)
        case .missed: Theme.danger.opacity(0.55)
        case .frozen: Theme.freeze
        case .off: Theme.line.opacity(0.55)
        case .pending: Theme.line
        }
    }
}
