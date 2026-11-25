import SwiftUI
import TakoKit

enum HabitDestination: Hashable {
    case detail(Int)
    case editor(Int)
    case new
}

struct TodayScreen: View {
    let store: HabitStore

    @State private var isReordering = false

    private var due: [Habit] { store.habits.filter(\.today.scheduled) }
    private var completed: Int { due.filter(\.today.done).count }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                header
                if let message = store.message, !store.isLoading {
                    Label(message, systemImage: "exclamationmark.circle")
                        .font(Theme.body(14, relativeTo: .footnote))
                        .foregroundStyle(Theme.danger)
                }
                if store.habits.isEmpty {
                    if store.isLoading {
                        ProgressView("Loading habits…")
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 52)
                    } else if store.hasLoaded {
                        emptyState
                    } else if store.message != nil {
                        Button("Try again") { Task { await store.refresh() } }
                            .buttonStyle(.takoOutline)
                    }
                } else {
                    ForEach(store.habits) { habit in
                        HabitCard(habit: habit, store: store)
                    }
                }
            }
            .frame(maxWidth: 560)
            .padding(20)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Today")
        .inlineTitle()
        .refreshable { await store.refresh() }
        .toolbar {
            if store.habits.count > 1 {
                ToolbarItem(placement: .leading) {
                    Button("Reorder") { isReordering = true }
                }
            }
            ToolbarItem(placement: .trailing) {
                NavigationLink(value: HabitDestination.new) {
                    Label("New habit", systemImage: "plus")
                        .labelStyle(.iconOnly)
                }
            }
        }
        .sheet(isPresented: $isReordering) { HabitOrderScreen(store: store) }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Eyebrow(Days.longLabel(store.today))
            Heading("One day", accent: "at a time.")
            if !due.isEmpty {
                let progress = Double(completed) / Double(due.count)
                ProgressView(value: progress) {
                    Text(completed == due.count ? "All done today." : "\(completed) of \(due.count) due habits done")
                        .font(Theme.body(15, relativeTo: .subheadline))
                        .foregroundStyle(Theme.textSecondary)
                }
                .tint(Theme.accent)
            }
            if store.pendingCount > 0 {
                Label("\(store.pendingCount) to sync", systemImage: "arrow.triangle.2.circlepath")
                    .font(Theme.body(13, relativeTo: .footnote))
                    .foregroundStyle(Theme.textSecondary)
            }
        }
        .padding(.bottom, 6)
    }

    private var emptyState: some View {
        Card {
            VStack(spacing: 12) {
                TakoView(look: PetLook(), stage: .hatchling, mood: .idle)
                    .frame(width: 128)
                Heading("Every habit gets", accent: "its own Tako.", size: 30)
                Text("Pick something small. Your Tako grows as you keep showing up.")
                    .foregroundStyle(Theme.textSecondary)
                NavigationLink("Add your first habit", value: HabitDestination.new)
                    .buttonStyle(.tako)
            }
            .font(Theme.body())
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 10)
        }
    }
}

private struct HabitOrderScreen: View {
    @Environment(\.dismiss) private var dismiss
    @State private var moving = false
    let store: HabitStore

    var body: some View {
        NavigationStack {
            List {
                ForEach(Array(store.habits.enumerated()), id: \.element.id) { index, habit in
                    HStack {
                        Text("\(habit.emoji) \(habit.name)")
                        Spacer()
                        moveButton(habit, index: index, direction: -1)
                        moveButton(habit, index: index, direction: 1)
                    }
                }
                .onMove { move(from: $0, to: $1) }
                if let message = store.message {
                    Text(message).foregroundStyle(Theme.danger)
                }
            }
            #if os(iOS)
            .environment(\.editMode, .constant(.active))
            #endif
            .navigationTitle("Reorder habits")
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .trailing) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .interactiveDismissDisabled(moving)
    }

    private func moveButton(_ habit: Habit, index: Int, direction: Int) -> some View {
        let upward = direction < 0
        return Button {
            move(from: IndexSet(integer: index), to: upward ? index - 1 : index + 2)
        } label: {
            Image(systemName: upward ? "arrow.up" : "arrow.down")
                .frame(minWidth: 32, minHeight: 44)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(upward ? "Move \(habit.name) up" : "Move \(habit.name) down")
        .disabled(moving || (upward ? index == 0 : index == store.habits.count - 1))
    }

    private func move(from source: IndexSet, to destination: Int) {
        guard !moving else { return }
        moving = true
        Task {
            await store.move(from: source, to: destination)
            moving = false
        }
    }
}
