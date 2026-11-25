import SwiftUI
import TakoKit

struct ArchivedHabitsView: View {
    let client: APIClient
    let store: HabitStore

    @State private var habits: [Habit]?
    @State private var updatingId: Int?
    @State private var habitToDelete: Habit?
    @State private var confirmingDeletion = false
    @State private var error: String?

    var body: some View {
        List {
            if let habits {
                if habits.isEmpty {
                    ContentUnavailableView("No archived habits", systemImage: "archivebox")
                        .listRowBackground(Color.clear)
                } else {
                    ForEach(habits) { habit in
                        HStack {
                            Text("\(habit.emoji) \(habit.name)")
                            Spacer()
                            if updatingId == habit.id {
                                ProgressView()
                                    .accessibilityLabel("Updating \(habit.name)")
                            } else {
                                Menu {
                                    Button("Restore", systemImage: "arrow.uturn.backward") {
                                        Task { await update(habit, delete: false) }
                                    }
                                    Button("Delete habit", systemImage: "trash", role: .destructive) {
                                        habitToDelete = habit
                                        confirmingDeletion = true
                                    }
                                } label: {
                                    Image(systemName: "ellipsis.circle")
                                        .frame(minWidth: 44, minHeight: 44)
                                }
                                .disabled(updatingId != nil)
                                .accessibilityLabel("Manage \(habit.name)")
                            }
                        }
                    }
                }
            } else if error == nil {
                ProgressView()
                    .accessibilityLabel("Loading archived habits")
            } else {
                Button("Reload archived habits") { Task { await load() } }
            }
            AccountError(message: error)
        }
        .groupedList()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .refreshable { await load() }
        .task { await load() }
        .navigationTitle("Archived habits")
        .inlineTitle()
        .confirmationDialog("Delete this habit?", isPresented: $confirmingDeletion, titleVisibility: .visible, presenting: habitToDelete) { habit in
            Button("Delete \(habit.name)", role: .destructive) {
                Task { await update(habit, delete: true) }
            }
        } message: { _ in
            Text("Its check-ins and notes will be deleted permanently.")
        }
    }

    private func load() async {
        guard updatingId == nil else { return }
        error = nil
        do {
            let result = try await client.habits(archived: true)
            if !Task.isCancelled, updatingId == nil { habits = result.habits }
        } catch {
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
    }

    private func update(_ habit: Habit, delete: Bool) async {
        guard updatingId == nil else { return }
        updatingId = habit.id
        error = nil
        defer { updatingId = nil }
        do {
            if delete {
                try await client.deleteHabit(habit.id)
            } else {
                let token = client.tokens.token()
                var input = HabitInput()
                input.archived = false
                let restored = try await client.updateHabit(habit.id, input)
                guard token != nil, client.tokens.token() == token else { return }
                store.put(restored)
            }
            habits?.removeAll { $0.id == habit.id }
            await store.refresh()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
