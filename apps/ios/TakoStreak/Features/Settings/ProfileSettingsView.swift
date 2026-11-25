import SwiftUI
import TakoKit

struct ProfileSettingsView: View {
    let session: Session
    let store: HabitStore
    let user: User

    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var email: String
    @State private var timeZone: String
    @State private var currentPassword = ""
    @State private var isSaving = false
    @State private var error: String?

    init(session: Session, store: HabitStore, user: User) {
        self.session = session
        self.store = store
        self.user = user
        _name = State(initialValue: user.username)
        _email = State(initialValue: user.email ?? "")
        _timeZone = State(initialValue: user.timezone)
    }

    private var cleanName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var cleanEmail: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var emailChanged: Bool { cleanEmail.lowercased() != (user.email ?? "").lowercased() }
    private var needsPassword: Bool { emailChanged && user.hasPassword }
    private var canSave: Bool {
        !cleanName.isEmpty && (!emailChanged || !cleanEmail.isEmpty) &&
        (!needsPassword || !currentPassword.isEmpty) &&
        (cleanName != user.username || emailChanged || timeZone != user.timezone)
    }

    var body: some View {
        Form {
            Section("Profile") {
                TextField("Name", text: $name)
                TextField("Email", text: $email)
                    .emailField()
                if needsPassword {
                    SecureField("Current password", text: $currentPassword)
                        .passwordField()
                }
            }

            Section {
                NavigationLink {
                    TimeZonePicker(selection: $timeZone)
                } label: {
                    LabeledContent("Time zone", value: TimeZonePicker.label(timeZone))
                }
            } footer: {
                Text("Your streaks and reminders follow this time zone.")
            }
            AccountError(message: error)
        }
        .disabled(isSaving)
        .groupedList()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Profile")
        .inlineTitle()
        .toolbar {
            ToolbarItem(placement: .trailing) {
                Button("Save") { Task { await save() } }
                    .disabled(!canSave || isSaving)
            }
        }
    }

    private func save() async {
        guard canSave, !isSaving else { return }
        isSaving = true
        error = nil
        defer { isSaving = false }

        let zoneChanged = timeZone != user.timezone
        let changes = APIClient.ProfileChanges(
            username: cleanName == user.username ? nil : cleanName,
            email: emailChanged ? cleanEmail : nil,
            password: needsPassword ? currentPassword : nil,
            timezone: zoneChanged ? timeZone : nil
        )
        if await session.update(changes) {
            if zoneChanged {
                let zone = TimeZone(identifier: timeZone) ?? .current
                store.setTimeZone(zone)
                await store.refresh()
            }
            currentPassword = ""
            dismiss()
        } else {
            error = session.message
        }
    }
}

private struct TimeZonePicker: View {
    @Binding var selection: String
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""

    private var zones: [String] {
        Set(TimeZone.knownTimeZoneIdentifiers + ["UTC", TimeZone.current.identifier, selection])
            .sorted()
            .filter { search.isEmpty || Self.label($0).localizedCaseInsensitiveContains(search) }
    }

    static func label(_ zone: String) -> String {
        zone.replacingOccurrences(of: "_", with: " ")
    }

    var body: some View {
        List {
            if search.isEmpty {
                Section {
                    option(TimeZone.current.identifier, title: "Use device time zone")
                }
            }
            ForEach(zones, id: \.self) { zone in
                option(zone, title: Self.label(zone))
            }
        }
        .searchable(text: $search, prompt: "Search time zones")
        .navigationTitle("Time zone")
        .inlineTitle()
    }

    private func option(_ zone: String, title: String) -> some View {
        Button {
            selection = zone
            dismiss()
        } label: {
            HStack {
                Text(title)
                Spacer()
                if selection == zone {
                    Image(systemName: "checkmark")
                        .accessibilityHidden(true)
                }
            }
            .foregroundStyle(Theme.text)
        }
        .accessibilityAddTraits(selection == zone ? [.isSelected] : [])
    }
}

struct PasswordSettingsView: View {
    let session: Session
    let hasPassword: Bool

    @Environment(\.dismiss) private var dismiss
    @State private var current = ""
    @State private var password = ""
    @State private var repeated = ""
    @State private var isSaving = false
    @State private var error: String?

    private var canSave: Bool {
        (!hasPassword || !current.isEmpty) && (8...72).contains(password.utf16.count) && password == repeated
    }

    var body: some View {
        Form {
            Section {
                if hasPassword {
                    SecureField("Current password", text: $current)
                        .passwordField()
                }
                SecureField("New password", text: $password)
                    .passwordField(isNew: true)
                SecureField("Repeat new password", text: $repeated)
                    .passwordField(isNew: true)
            } footer: {
                Text("Use 8 to 72 characters. This signs you out on other devices.")
            }
            AccountError(message: error)
        }
        .disabled(isSaving)
        .groupedList()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle(hasPassword ? "Change password" : "Set a password")
        .inlineTitle()
        .toolbar {
            ToolbarItem(placement: .trailing) {
                Button("Save") { Task { await save() } }
                    .disabled(!canSave || isSaving)
            }
        }
    }

    private func save() async {
        guard canSave, !isSaving else { return }
        isSaving = true
        error = nil
        defer { isSaving = false }
        if await session.changePassword(current: hasPassword ? current : nil, new: password) {
            dismiss()
        } else {
            error = session.message
        }
    }
}

struct DeleteAccountView: View {
    let session: Session
    let hasPassword: Bool

    @State private var password = ""
    @State private var confirmation = ""
    @State private var isDeleting = false
    @State private var error: String?

    private var canDelete: Bool {
        hasPassword ? !password.isEmpty : confirmation == "DELETE"
    }

    var body: some View {
        Form {
            Section {
                Text("This permanently deletes your account, habits, notes, and check-ins.")
                    .foregroundStyle(Theme.textSecondary)
                if hasPassword {
                    SecureField("Current password", text: $password)
                        .passwordField()
                } else {
                    TextField("Type DELETE to confirm", text: $confirmation)
                        .plainField()
                }
                Button("Permanently delete account", role: .destructive) {
                    Task { await delete() }
                }
                .disabled(!canDelete || isDeleting)
                AccountError(message: error)
            }
        }
        .disabled(isDeleting)
        .groupedList()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Delete account")
        .inlineTitle()
    }

    private func delete() async {
        guard canDelete, !isDeleting else { return }
        isDeleting = true
        error = nil
        defer { isDeleting = false }
        if !(await session.deleteAccount(password: hasPassword ? password : nil, confirm: hasPassword ? nil : confirmation)) {
            error = session.message
        }
    }
}
