import SwiftUI
import TakoKit

struct RootView: View {
    @Bindable var model: AppModel
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if model.session.isSignedIn {
                tabs
            } else if model.isClearingSession {
                ProgressView("Signing out")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                AuthView(session: model.session)
            }
        }
        .background(Theme.background.ignoresSafeArea())
        .tint(Theme.action)
        .task(id: model.session.isSignedIn) {
            await model.sessionChanged()
        }
        .task(id: scenePhase == .active && model.session.isSignedIn) {
            if scenePhase == .active { await model.synchronizeWhileActive() }
        }
        .onChange(of: model.store.signedOut) { _, ended in
            if ended { model.sessionExpired() }
        }
        .onReceive(NotificationCenter.default.publisher(for: APIClient.sessionDidEnd, object: model.client)
            .receive(on: DispatchQueue.main)) { _ in
            model.sessionExpired()
        }
        #if os(iOS)
        .onChange(of: model.store.habits.map { "\($0.id):\($0.name)" }, initial: true) { _, _ in
            TakoShortcuts.updateAppShortcutParameters()
        }
        #endif
        .sheet(item: Binding(get: { model.store.celebration }, set: { model.store.celebration = $0 })) { celebration in
            CelebrationView(celebration: celebration) { model.store.celebration = nil }
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
    }

    private var tabs: some View {
        TabView(selection: $model.tab) {
            NavigationStack(path: $model.path) {
                TodayScreen(store: model.store)
                    .navigationDestination(for: HabitDestination.self) { route in
                        switch route {
                        case let .detail(id):
                            HabitDetailScreen(habitID: id, store: model.store)
                        case let .editor(id):
                            if let habit = model.store.habit(id) {
                                HabitEditorScreen(store: model.store, habit: habit)
                            } else {
                                ContentUnavailableView("Habit unavailable", systemImage: "circle.dashed")
                            }
                        case .new:
                            HabitEditorScreen(store: model.store)
                        }
                    }
            }
            .tabItem { Label("Today", systemImage: "sun.max") }
            .tag(AppTab.today)

            NavigationStack {
                FriendsView(client: model.client, store: model.store, pendingInvite: $model.pendingInvite)
            }
            .tabItem { Label("Friends", systemImage: "person.2") }
            .tag(AppTab.friends)

            NavigationStack {
                SettingsView(session: model.session, client: model.client, store: model.store)
            }
            .tabItem { Label("Settings", systemImage: "gearshape") }
            .tag(AppTab.settings)
        }
    }
}

private struct CelebrationView: View {
    let celebration: Celebration
    let dismiss: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                TakoView(
                    look: celebration.habit.pet.look,
                    stage: celebration.habit.pet.stage,
                    mood: .happy,
                    cheer: appeared ? 1 : 0
                )
                .frame(width: 150)
                .background(alignment: .center) { confetti.accessibilityHidden(true) }

                Heading(celebration.title, size: 29)
                    .multilineTextAlignment(.center)
                Text(celebration.subtitle)
                    .font(Theme.body(16))
                    .foregroundStyle(Theme.textSecondary)
                    .multilineTextAlignment(.center)

                Button("Keep going", action: dismiss)
                    .buttonStyle(.tako)
                    .padding(.top, 6)
            }
            .frame(maxWidth: .infinity)
            .padding(28)
        }
        .background(Theme.surface.ignoresSafeArea())
        .onAppear {
            if reduceMotion { appeared = true }
            else { withAnimation(.spring(response: 0.65, dampingFraction: 0.7)) { appeared = true } }
        }
    }

    private var confetti: some View {
        ZStack {
            ForEach(0..<12) { index in
                let angle = Double(index) / 12 * Double.pi * 2
                let distance: Double = index.isMultiple(of: 2) ? 104 : 84
                let colors = [Theme.accent, Theme.tako300, Theme.freeze]
                Capsule()
                    .fill(colors[index % colors.count])
                    .frame(width: 4, height: 10)
                    .rotationEffect(.radians(angle + .pi / 2))
                    .offset(x: appeared ? cos(angle) * distance : 0, y: appeared ? sin(angle) * distance * 0.68 : 0)
                    .opacity(appeared ? 1 : 0)
            }
        }
    }
}
