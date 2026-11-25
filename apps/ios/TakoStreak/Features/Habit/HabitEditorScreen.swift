import SwiftUI
import TakoKit

struct HabitEditorScreen: View {
    @Environment(\.dismiss) private var dismiss

    let store: HabitStore
    let habit: Habit?

    @State private var draft: Draft
    @State private var saving = false
    @State private var error: String?
    @State private var reminderPermission = ReminderPermission.notDetermined

    init(store: HabitStore, habit: Habit? = nil) {
        self.store = store
        self.habit = habit
        _draft = State(initialValue: Draft(habit: habit))
    }

    private var level: Int { store.habit(habit?.id ?? 0)?.pet.level ?? habit?.pet.level ?? 1 }

    var body: some View {
        Form {
            habitFields
            scheduleFields
            trackingFields
            reminderFields
            takoFields
            if let error {
                Text(error).foregroundStyle(Theme.danger)
            }
        }
        .dismissKeyboardOnScroll()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle(habit == nil ? "New habit" : "Edit habit")
        .inlineTitle()
        .toolbar {
            ToolbarItem(placement: .trailing) {
                Button("Save", action: save)
                    .fontWeight(.semibold)
                    .disabled(saving || !draft.isValid)
            }
        }
        .disabled(saving)
        .task { reminderPermission = await Reminders.authorizationStatus() }
    }

    private var habitFields: some View {
        Section("The habit") {
            TextField("Habit name", text: $draft.name, prompt: Text("Read ten pages"))
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(Catalog.emojis, id: \.self) { emoji in
                        Button {
                            draft.emoji = emoji
                        } label: {
                            Text(emoji)
                                .font(.title3)
                                .frame(width: 44, height: 44)
                                .background(draft.emoji == emoji ? Theme.tint : Theme.surface, in: Circle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(draft.emoji == emoji ? .isSelected : [])
                    }
                }
            }
            .accessibilityLabel("Suggested emoji")
            LabeledContent("Emoji") {
                TextField("Emoji", text: $draft.emoji)
                    .plainField()
                    .multilineTextAlignment(.trailing)
            }
        }
    }

    private var scheduleFields: some View {
        Section("Schedule") {
            Picker("Schedule", selection: $draft.schedule.kind) {
                Text("Every day").tag(ScheduleKind.daily)
                Text("Specific days").tag(ScheduleKind.weekdays)
                Text("Times a week").tag(ScheduleKind.weekly)
            }
            if draft.schedule.kind == .weekdays {
                ForEach(0..<7) { weekday in
                    Toggle(Days.shortWeekdays[weekday], isOn: Binding(
                        get: { draft.schedule.days.contains(weekday) },
                        set: { setWeekday(weekday, selected: $0) }
                    ))
                }
                if draft.schedule.days.isEmpty {
                    Text("Choose at least one day.")
                        .foregroundStyle(Theme.danger)
                }
            }
            if draft.schedule.kind == .weekly {
                Stepper("\(draft.schedule.target) days per week", value: $draft.schedule.target, in: 1...7)
            }
        }
    }

    private var trackingFields: some View {
        Section("Daily goal") {
            Toggle("Track a count", isOn: $draft.isCounted)
            if draft.isCounted {
                LabeledContent("Goal") {
                    TextField("Goal", text: $draft.goalText)
                        .numberField()
                        .multilineTextAlignment(.trailing)
                }
                TextField("Unit", text: $draft.unit, prompt: Text("e.g. pages"))
                if draft.goal == nil {
                    Text("Enter a whole number from 2 to 1,000.")
                        .foregroundStyle(Theme.danger)
                }
            }
        }
    }

    private var reminderFields: some View {
        Section {
            Toggle("Remind me", isOn: $draft.hasReminder)
            if draft.hasReminder {
                DatePicker("Time", selection: $draft.reminder, displayedComponents: .hourAndMinute)
                    .environment(\.timeZone, .gmt)
            }
        } header: {
            Text("Reminder")
        } footer: {
            if draft.hasReminder {
                Text("Uses the time zone in your account settings.")
                if reminderPermission != .allowed {
                    Text("Enable notifications in the TakoStreak Settings tab to receive reminders.")
                }
            }
        }
    }

    private var takoFields: some View {
        Section("Your Tako") {
            VStack(spacing: 6) {
                TakoView(look: draft.look, stage: habit?.pet.stage ?? .hatchling, mood: .idle)
                    .frame(width: 124)
                Text(TakoLines.line(draft.look.personality, .idle))
                    .font(Theme.body(15, relativeTo: .subheadline))
                    .foregroundStyle(Theme.textSecondary)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            TextField("Tako name", text: $draft.look.name)
            Picker("Color", selection: $draft.look.color) {
                ForEach(Catalog.colors) { color in
                    Label {
                        Text(color.label)
                    } icon: {
                        Image(systemName: "circle.fill").foregroundStyle(Color(hex: color.hex))
                    }
                    .tag(color.id)
                }
            }
            .habitPickerStyle()
            unlockablePicker("Pattern", choices: Catalog.patterns, selection: $draft.look.pattern)
            unlockablePicker("Accessory", choices: Catalog.accessories, selection: $draft.look.accessory)
            Picker("Personality", selection: $draft.look.personality) {
                ForEach(Catalog.personalities) { personality in
                    Text(personality.label).tag(personality.id)
                }
            }
            .habitPickerStyle()
            if let info = Catalog.personalities.first(where: { $0.id == draft.look.personality }) {
                Text(info.blurb)
                    .font(.footnote)
                    .foregroundStyle(Theme.textSecondary)
            }
        }
    }

    private func unlockablePicker(
        _ label: String,
        choices: [Catalog.Unlockable],
        selection: Binding<String>
    ) -> some View {
        Picker(label, selection: selection) {
            ForEach(choices) { choice in
                let locked = choice.level > level && choice.id != selection.wrappedValue
                Text(locked ? "\(choice.label) · Level \(choice.level)" : choice.label)
                    .tag(choice.id)
                    .disabled(locked)
            }
        }
        .habitPickerStyle()
    }

    private func setWeekday(_ weekday: Int, selected: Bool) {
        var days = Set(draft.schedule.days)
        if selected { days.insert(weekday) }
        else { days.remove(weekday) }
        draft.schedule.days = days.sorted()
    }

    private func save() {
        guard !saving, draft.isValid else { return }
        let input = draft.input(comparing: habit)
        error = nil
        saving = true
        Task {
            defer { saving = false }
            let saved: Habit?
            if let habit {
                saved = await store.update(habit.id, input)
            } else {
                saved = await store.create(input)
            }
            if saved != nil {
                dismiss()
            } else {
                error = store.message ?? "Couldn't save the habit."
            }
        }
    }

    private struct Draft {
        var name: String
        var emoji: String
        var schedule: Schedule
        var isCounted: Bool
        var goalText: String
        var unit: String
        var hasReminder: Bool
        var reminder: Date
        var look: PetLook

        private static let clock: Calendar = {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = .gmt
            return calendar
        }()

        init(habit: Habit?) {
            name = habit?.name ?? ""
            emoji = habit?.emoji ?? "🐙"
            schedule = habit?.schedule ?? Schedule()
            if schedule.days.isEmpty { schedule.days = Schedule().days }
            isCounted = habit?.isCounted ?? false
            goalText = String(max(2, habit?.goal ?? 0))
            unit = habit?.unit ?? ""
            hasReminder = habit?.reminderTime != nil
            let parts = habit?.reminderTime?.split(separator: ":").compactMap { Int($0) } ?? []
            let hour = parts.first ?? 9
            let minute = parts.last ?? 0
            reminder = Self.clock.date(from: DateComponents(year: 2000, month: 1, day: 1, hour: hour, minute: minute)) ?? .now
            look = habit?.pet.look ?? PetLook()
        }

        var goal: Int? {
            guard isCounted else { return 1 }
            guard let goal = Int(goalText), (2...1_000).contains(goal) else { return nil }
            return goal
        }

        var isValid: Bool {
            (1...60).contains(clean(name).utf16.count)
                && (1...16).contains(clean(emoji).utf16.count)
                && (1...24).contains(clean(look.name).utf16.count)
                && (!isCounted || clean(unit).utf16.count <= 20)
                && goal != nil
                && (schedule.kind != .weekdays || !schedule.days.isEmpty)
        }

        func input(comparing habit: Habit?) -> HabitInput {
            var input = HabitInput()
            input.name = clean(name)
            input.emoji = clean(emoji)
            input.schedule = schedule
            input.goal = goal
            input.unit = isCounted ? clean(unit) : ""
            let time = Self.clock.dateComponents([.hour, .minute], from: reminder)
            input.reminderTime = .some(hasReminder ? String(format: "%02d:%02d", time.hour ?? 9, time.minute ?? 0) : nil)

            let previous = habit?.pet.look
            var pet = HabitInput.PetChanges()
            let name = clean(look.name)
            if name != previous?.name { pet.name = name }
            if look.color != previous?.color { pet.color = look.color }
            if look.pattern != previous?.pattern { pet.pattern = look.pattern }
            if look.accessory != previous?.accessory { pet.accessory = look.accessory }
            if look.personality != previous?.personality { pet.personality = look.personality }
            input.pet = pet
            return input
        }

        private func clean(_ value: String) -> String {
            value.trimmingCharacters(in: .whitespacesAndNewlines)
        }
    }
}

private extension View {
    func habitPickerStyle() -> some View {
        #if os(iOS)
        pickerStyle(.navigationLink)
        #else
        pickerStyle(.menu)
        #endif
    }
}
