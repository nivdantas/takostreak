import SwiftUI
import TakoKit
import UniformTypeIdentifiers

struct SettingsView: View {
    let session: Session
    let client: APIClient
    let store: HabitStore

    @ObservedObject private var feedback = FeedbackPlayer.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var reminderPermission: ReminderPermission?
    @State private var checkingPermission = false
    @State private var exportDocument: AccountExport?
    @State private var showingExporter = false
    @State private var loadingExport = false
    @State private var confirmingSignOut = false
    @State private var error: String?

    var body: some View {
        List {
            Section("Account") {
                if let user = session.user {
                    NavigationLink {
                        ProfileSettingsView(session: session, store: store, user: user)
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(user.username)
                            if let email = user.email {
                                Text(email)
                                    .font(.footnote)
                                    .foregroundStyle(Theme.textSecondary)
                            }
                        }
                    }
                    NavigationLink {
                        PasswordSettingsView(session: session, hasPassword: user.hasPassword)
                    } label: {
                        Text(user.hasPassword ? "Change password" : "Set a password")
                    }
                } else {
                    Button("Reload account") { Task { await session.load() } }
                    AccountError(message: session.message)
                }
            }

            Section {
                switch reminderPermission {
                case .allowed:
                    Label("Notifications are enabled", systemImage: "bell")
                        .foregroundStyle(Theme.text)
                case .notDetermined:
                    Button("Enable notifications", systemImage: "bell") {
                        Task { await enableNotifications() }
                    }
                    .disabled(checkingPermission)
                case .denied:
                    Button("Open system settings", systemImage: "bell.slash") { Platform.openSettings() }
                case nil:
                    ProgressView()
                        .accessibilityLabel("Checking notification permissions")
                }
            } header: {
                Text("Reminders")
            } footer: {
                if case .denied = reminderPermission {
                    Text("Allow TakoStreak notifications in your iPhone settings to receive reminders.")
                } else {
                    Text("Set a reminder time on each habit you want to be notified about.")
                }
            }

            Section("Feedback") {
                Toggle("Sound effects", isOn: $feedback.soundsOn)
                Toggle("Haptics", isOn: $feedback.hapticsOn)
            }

            Section("Data") {
                NavigationLink("Archived habits") {
                    ArchivedHabitsView(client: client, store: store)
                }
                Button(action: { Task { await prepareExport() } }) {
                    if loadingExport {
                        ProgressView()
                            .accessibilityLabel("Preparing export")
                    } else {
                        Label("Export my data", systemImage: "square.and.arrow.up")
                    }
                }
                .disabled(loadingExport)
                AccountError(message: error)
                Link("Privacy policy", destination: client.privacyPolicyURL)
            }

            Section {
                Button("Sign out") { confirmingSignOut = true }
                if let user = session.user {
                    NavigationLink {
                        DeleteAccountView(session: session, hasPassword: user.hasPassword)
                    } label: {
                        Text("Delete account")
                            .foregroundStyle(Theme.danger)
                    }
                }
            }
        }
        .groupedList()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Settings")
        .largeTitle()
        .task(id: scenePhase) {
            if scenePhase == .active { reminderPermission = await Reminders.authorizationStatus() }
        }
        .fileExporter(isPresented: $showingExporter, document: exportDocument, contentType: .json, defaultFilename: "takostreak-export") { result in
            exportDocument = nil
            if case .failure(let failure) = result {
                error = failure.localizedDescription
            }
        }
        .confirmationDialog("Sign out of TakoStreak?", isPresented: $confirmingSignOut, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) { session.signOut() }
        } message: {
            if store.pendingCount > 0 {
                Text("You have check-ins waiting to sync. Signing out removes them from this device.")
            }
        }
    }

    private func enableNotifications() async {
        guard !checkingPermission else { return }
        checkingPermission = true
        defer { checkingPermission = false }
        if await Reminders.requestPermission(), session.isSignedIn {
            let zone = TimeZone(identifier: session.user?.timezone ?? "") ?? .current
            await Reminders.schedule(for: store.habits, timeZone: zone)
        }
        reminderPermission = await Reminders.authorizationStatus()
    }

    private func prepareExport() async {
        guard !loadingExport else { return }
        loadingExport = true
        error = nil
        defer { loadingExport = false }
        do {
            exportDocument = AccountExport(data: try await client.exportAccount())
            showingExporter = true
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct AccountExport: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    let data: Data

    init(data: Data) { self.data = data }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else {
            throw CocoaError(.fileReadCorruptFile)
        }
        self.data = data
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}
