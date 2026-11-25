import SwiftUI
import TakoKit

struct HabitDetailScreen: View {
    @Environment(\.dismiss) private var dismiss

    let habitID: Int
    let store: HabitStore

    @State private var detail: HabitDetail?
    @State private var loadError: String?
    @State private var actionError: String?
    @State private var success: String?
    @State private var pendingNotes: [String: String] = [:]
    @State private var action: HabitAction?
    @State private var busy = false
    @State private var showingShare = false

    private var live: Habit? { store.habit(habitID) }
    private var habit: Habit? { live ?? detail?.habit }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                if let habit {
                    hero(habit)
                    if !habit.archived {
                        Card {
                            VStack(alignment: .leading, spacing: 8) {
                                Eyebrow("Check-ins")
                                HabitCheckIns(
                                    habit: habit,
                                    store: store,
                                    notes: detail.map { _ in notes },
                                    onSave: noteSaved
                                )
                            }
                        }
                    }
                    stats(habit)
                    HabitMilestones(habit: habit)

                    if let detail {
                        HabitHistory(days: history(for: habit, in: detail), color: habit.pet.color)
                        HabitWeeklyChart(weeks: detail.stats.weeks)
                    }
                    if !notes.isEmpty {
                        noteHistory
                    }
                    if let loadError {
                        status(loadError, error: true)
                        Button("Reload history") { Task { await load() } }
                            .buttonStyle(.takoOutline)
                    } else if detail == nil {
                        ProgressView("Loading history…")
                    }

                    sharing(habit)
                    options(habit)

                    if let actionError { status(actionError, error: true) }
                } else if let loadError {
                    ContentUnavailableView {
                        Label("Habit unavailable", systemImage: "exclamationmark.circle")
                    } description: {
                        Text(loadError)
                    } actions: {
                        Button("Try again") { Task { await load() } }
                            .buttonStyle(.takoOutline)
                    }
                } else {
                    ProgressView("Loading habit…")
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 48)
                }
            }
            .frame(maxWidth: 560)
            .padding(20)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle(habit?.name ?? "Habit")
        .inlineTitle()
        .refreshable {
            await store.refresh()
            await load()
        }
        .task(id: live) { await load() }
        .sheet(isPresented: $showingShare) {
            HabitShareScreen(habitID: habitID, store: store) {
                success = "Invitation sent. Your shared streak starts when your friend accepts."
            }
        }
        .confirmationDialog(
            action?.question ?? "",
            isPresented: Binding(get: { action != nil }, set: { if !$0 { action = nil } }),
            titleVisibility: .visible,
            presenting: action
        ) { selected in
            Button(selected.title, role: .destructive) { act(selected) }
        } message: { selected in
            Text(selected.message)
        }
    }

    private func hero(_ habit: Habit) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            TakoView(habit: habit, cheer: habit.today.done ? 1 : 0)
                .frame(width: 162)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(Theme.skin(habit.pet.color).opacity(0.24), in: RoundedRectangle(cornerRadius: Theme.corner))
            Eyebrow(habit.scheduleDescription)
            Heading("\(habit.emoji) \(habit.name)", size: 32)
            Text("\(habit.pet.name): \(habit.line)")
                .font(Theme.body())
                .foregroundStyle(Theme.textSecondary)
            ProgressView(value: habit.pet.progress) {
                Text("\(Catalog.label(habit.pet.stage)) · Level \(habit.pet.level)")
                    .font(Theme.body(15, relativeTo: .subheadline).weight(.semibold))
                    .foregroundStyle(Theme.text)
            } currentValueLabel: {
                if let next = habit.pet.next {
                    Text("\(max(0, next - habit.pet.total)) more check-ins to level \(habit.pet.level + 1)")
                } else {
                    Text("Max level")
                }
            }
            .tint(Theme.accent)
            if !habit.archived {
                NavigationLink(value: HabitDestination.editor(habit.id)) {
                    Label("Edit habit and Tako", systemImage: "pencil")
                }
                .buttonStyle(.takoOutline)
            }
        }
    }

    private func stats(_ habit: Habit) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Eyebrow("Streak and progress")
                LabeledContent("Current streak", value: unitLabel(habit.streakUnit, habit.streak))
                LabeledContent("Best streak", value: unitLabel(habit.streakUnit, habit.best))
                LabeledContent("Days done", value: habit.total.formatted())
                if let detail {
                    let rate = detail.stats.completion30?.formatted(.percent.precision(.fractionLength(0)))
                    LabeledContent("Last 30 days", value: rate ?? "No history yet")
                }
                LabeledContent("Streak freezes", value: habit.freezes.formatted())
                Text(habit.streakUnit == .week
                    ? "Earn a freeze every four weeks in a row, up to two."
                    : "Earn a freeze every seven days in a row, up to two."
                )
                .font(Theme.body(13, relativeTo: .footnote))
                .foregroundStyle(Theme.textMuted)
            }
            .font(Theme.body(15, relativeTo: .subheadline))
            .foregroundStyle(Theme.text)
        }
    }

    private var notes: [String: String] {
        var entries = Dictionary(uniqueKeysWithValues: (detail?.notes ?? []).map { ($0.day, $0.note) })
        for (day, note) in pendingNotes {
            entries[day] = note.isEmpty ? nil : note
        }
        if let habit {
            entries[habit.today.day] = habit.today.note.isEmpty ? nil : habit.today.note
        }
        return entries
    }

    private var noteHistory: some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Eyebrow("Notes")
                ForEach(notes.keys.sorted(by: >), id: \.self) { day in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(Days.shortLabel(day))
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.textMuted)
                        Text(notes[day] ?? "")
                            .font(Theme.body())
                            .foregroundStyle(Theme.text)
                            .textSelection(.enabled)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func sharing(_ habit: Habit) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Eyebrow("Together")
                if let share = habit.share {
                    LabeledContent("Shared streak", value: unitLabel(share.unit, share.streak))
                    LabeledContent("Shared best", value: unitLabel(share.unit, share.best))
                    ForEach(share.members) { member in
                        HStack(spacing: 10) {
                            TakoView(
                                look: member.pet.look,
                                stage: member.pet.stage,
                                mood: member.doneToday ? .happy : .idle,
                                interactive: false
                            )
                            .frame(width: 44)
                            .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(member.username).fontWeight(.semibold)
                                Text(member.doneToday ? "Checked in today" : "Waiting for today's check-in")
                                    .font(Theme.body(13, relativeTo: .footnote))
                                    .foregroundStyle(Theme.textMuted)
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                    Button("Leave shared streak") { action = .leaveShare }
                        .buttonStyle(.takoOutline)
                        .disabled(busy)
                } else if !habit.archived {
                    Text("Keep a streak with a friend. It grows when you both check in.")
                        .foregroundStyle(Theme.textSecondary)
                    Button("Invite a friend") {
                        success = nil
                        showingShare = true
                    }
                    .buttonStyle(.takoOutline)
                } else {
                    Text("Restore this habit to share its streak.")
                        .foregroundStyle(Theme.textSecondary)
                }
                if let success { status(success, error: false) }
            }
            .font(Theme.body(15, relativeTo: .subheadline))
            .foregroundStyle(Theme.text)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func options(_ habit: Habit) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if habit.archived {
                Button("Restore habit") { act(.archive(false)) }
                    .buttonStyle(.takoOutline)
            } else {
                Button("Archive habit") { action = .archive(true) }
                    .buttonStyle(.takoOutline)
            }
            Button("Delete habit", role: .destructive) { action = .delete }
                .font(Theme.body(15, relativeTo: .subheadline))
                .foregroundStyle(Theme.danger)
                .frame(minHeight: 44)
        }
        .disabled(busy)
    }

    private func status(_ message: String, error: Bool) -> some View {
        Label(message, systemImage: error ? "exclamationmark.circle" : "checkmark.circle")
            .font(Theme.body(14, relativeTo: .footnote))
            .foregroundStyle(error ? Theme.danger : Theme.textSecondary)
    }

    private func history(for habit: Habit, in detail: HabitDetail) -> [DayState] {
        guard let oldestRecent = habit.days.first?.day else { return detail.habit.days }
        return detail.habit.days.filter { $0.day < oldestRecent } + habit.days
    }

    private func noteSaved(_ day: String, _ note: String?) async {
        if let note { pendingNotes[day] = note }
    }

    private func load() async {
        do {
            let loaded = try await store.client.habit(habitID)
            try Task.checkCancellation()
            detail = loaded
            loadError = nil
            if store.pendingCount == 0 { pendingNotes = [:] }
        } catch is CancellationError {
            return
        } catch APIError.signedOut {
            await store.refresh()
        } catch {
            if !Task.isCancelled {
                loadError = error.localizedDescription
            }
        }
    }

    private func act(_ action: HabitAction) {
        guard !busy, let habit, let token = store.client.tokens.token() else { return }
        actionError = nil
        success = nil
        busy = true
        Task {
            defer { busy = false }
            guard store.client.tokens.token() == token else { return }
            switch action {
            case .archive(let archived):
                if await store.archive(habit, archived) {
                    dismiss()
                } else {
                    actionError = store.message
                }
            case .delete:
                if await store.delete(habit) {
                    dismiss()
                } else {
                    actionError = store.message
                }
            case .leaveShare:
                do {
                    let updated = try await store.client.usingSessionToken(token).leaveShare(habitID)
                    guard store.client.tokens.token() == token else { return }
                    store.put(updated)
                    await store.refresh()
                    await load()
                } catch APIError.signedOut {
                    store.client.endSession(ifCurrent: token)
                } catch {
                    actionError = error.localizedDescription
                }
            }
        }
    }

    private enum HabitAction {
        case archive(Bool), delete, leaveShare

        var question: String {
            switch self {
            case .archive: "Archive this habit?"
            case .delete: "Delete this habit?"
            case .leaveShare: "Leave this shared streak?"
            }
        }

        var title: String {
            switch self {
            case .archive: "Archive habit"
            case .delete: "Delete habit"
            case .leaveShare: "Leave streak"
            }
        }

        var message: String {
            switch self {
            case .archive: "You can restore the habit and its history from Settings. Any shared streak ends."
            case .delete: "This permanently removes the habit, its Tako and every check-in."
            case .leaveShare: "Each person keeps their own habit and history."
            }
        }
    }
}

private struct HabitShareScreen: View {
    @Environment(\.dismiss) private var dismiss

    let habitID: Int
    let store: HabitStore
    let sent: () -> Void

    @State private var friends: [Friend]?
    @State private var friendID: Int?
    @State private var error: String?
    @State private var sending = false

    var body: some View {
        NavigationStack {
            List {
                if let friends {
                    if friends.isEmpty {
                        Text("Add a friend from the Friends tab before sharing a habit.")
                    } else {
                        Picker("Friend", selection: $friendID) {
                            Text("Select a friend").tag(Int?.none)
                            ForEach(friends) { friend in
                                Text(friend.username).tag(Optional(friend.id))
                            }
                        }
                    }
                } else if error == nil {
                    ProgressView("Loading friends…")
                }
                if let error {
                    Text(error).foregroundStyle(Theme.danger)
                    if friends == nil {
                        Button("Try again") { Task { await load() } }
                    }
                }
            }
            .navigationTitle("Share streak")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .leading) {
                    Button("Cancel") { dismiss() }
                        .disabled(sending)
                }
                ToolbarItem(placement: .trailing) {
                    Button("Send", action: send)
                        .disabled(friendID == nil || sending)
                }
            }
            .task { await load() }
        }
        .interactiveDismissDisabled(sending)
    }

    private func load() async {
        error = nil
        do {
            friends = try await store.client.friends().friends
        } catch APIError.signedOut {
            await store.refresh()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func send() {
        guard !sending, let friendID, let token = store.client.tokens.token() else { return }
        error = nil
        sending = true
        Task {
            defer { sending = false }
            guard store.client.tokens.token() == token else { return }
            do {
                try await store.client.usingSessionToken(token).share(habitID, with: friendID)
                guard store.client.tokens.token() == token else { return }
                sent()
                dismiss()
            } catch APIError.signedOut {
                store.client.endSession(ifCurrent: token)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
