import SwiftUI
import TakoKit

struct FriendsView: View {
    let client: APIClient
    let store: HabitStore
    @Binding var pendingInvite: String?

    @State private var page: FriendsPage?
    @State private var invite: Invite?
    @State private var enteredLink = ""
    @State private var invitePreview: (token: String, result: Result<InvitePreview, Error>)?
    @State private var isUpdating = false
    @State private var friendToRemove: Friend?
    @State private var confirmingRemoval = false
    @State private var error: String?
    @State private var status: String?

    var body: some View {
        List {
            Section {
                Text("Share a streak and keep it going by both checking in.")
                Button("Create invite link", systemImage: "link.badge.plus") {
                    Task { await update { invite = try await client.createInvite() } }
                }
                if let invite {
                    ShareLink(item: invite.url) {
                        Label("Share invite link", systemImage: "square.and.arrow.up")
                    }
                    Text("Anyone with the link can add you for seven days.")
                        .font(.footnote)
                        .foregroundStyle(Theme.textSecondary)
                }
            } header: {
                Text("Invite a friend")
            }

            Section {
                TextField("Paste an invite link", text: $enteredLink)
                    .plainField()
                    .submitLabel(.go)
                    .onSubmit(openEnteredLink)
                Button("Open link", action: openEnteredLink)
                    .disabled(enteredLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                if let token = pendingInvite {
                    inviteRow(token)
                }
            } header: {
                Text("Join a friend")
            }

            if let page, !page.requests.isEmpty {
                Section("Shared streak requests") {
                    ForEach(page.requests) { request in
                        VStack(alignment: .leading, spacing: 8) {
                            Text("\(request.habit.emoji) \(request.habit.name)")
                                .font(.headline)
                            Text("From \(request.from.username)")
                                .foregroundStyle(Theme.textSecondary)
                            HStack {
                                Button("Accept") {
                                    Task { await respond(to: request, accept: true) }
                                }
                                .buttonStyle(.borderedProminent)
                                .accessibilityLabel("Accept \(request.habit.name) from \(request.from.username)")
                                Button("Decline", role: .destructive) {
                                    Task { await respond(to: request, accept: false) }
                                }
                                .buttonStyle(.bordered)
                                .accessibilityLabel("Decline \(request.habit.name) from \(request.from.username)")
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }
            }

            Section("Your friends") {
                if let page {
                    if page.friends.isEmpty {
                        Text("No friends yet.")
                            .foregroundStyle(Theme.textSecondary)
                    }
                    ForEach(page.friends) { friend in
                        HStack {
                            Label(friend.username, systemImage: "person.circle")
                            Spacer()
                            Button(role: .destructive) {
                                friendToRemove = friend
                                confirmingRemoval = true
                            } label: {
                                Image(systemName: "person.crop.circle.badge.minus")
                                    .frame(minWidth: 44, minHeight: 44)
                            }
                            .buttonStyle(.borderless)
                            .accessibilityLabel("Remove \(friend.username)")
                        }
                    }
                } else if error == nil {
                    ProgressView()
                        .accessibilityLabel("Loading friends")
                } else {
                    Button("Reload friends") { Task { await load() } }
                }
            }
            if error != nil || status != nil {
                Section {
                    AccountError(message: error)
                    if let status {
                        Text(status)
                            .font(.footnote)
                            .foregroundStyle(Theme.textSecondary)
                    }
                }
            }
        }
        .disabled(isUpdating)
        .refreshable { await load() }
        .task { await load() }
        .task(id: pendingInvite) {
            if let token = pendingInvite {
                await loadPreview(token)
            }
        }
        .groupedList()
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Friends")
        .largeTitle()
        .confirmationDialog("Remove this friend?", isPresented: $confirmingRemoval, titleVisibility: .visible, presenting: friendToRemove) { friend in
            Button("Remove \(friend.username)", role: .destructive) {
                Task {
                    await update {
                        try await client.removeFriend(friend.id)
                        status = "\(friend.username) was removed."
                        await load(clearError: false)
                        await store.refresh()
                    }
                }
            }
        } message: { _ in
            Text("Your shared streaks with this friend will end.")
        }
    }

    @ViewBuilder
    private func inviteRow(_ token: String) -> some View {
        if let invitePreview, invitePreview.token == token {
            switch invitePreview.result {
            case .success(let preview):
                if preview.isOwn {
                    Text("This is your own invite link.")
                        .foregroundStyle(Theme.textSecondary)
                } else {
                    Text("\(preview.from.username) invited you to be friends.")
                    Button("Accept invite") {
                        Task {
                            await update {
                                let friend = try await client.acceptInvite(token)
                                if pendingInvite == token { clearInvite() }
                                status = "You and \(friend.username) are now friends."
                                await load(clearError: false)
                            }
                        }
                    }
                }
            case .failure(let error):
                AccountError(message: error.localizedDescription)
                Button("Retry invite") { Task { await loadPreview(token) } }
            }
        } else {
            ProgressView()
                .accessibilityLabel("Loading invite")
        }
        Button("Dismiss invite", action: clearInvite)
            .foregroundStyle(Theme.textSecondary)
    }

    private func openEnteredLink() {
        let value = enteredLink.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: value), let token = APIClient.inviteToken(from: url) else {
            error = "Paste a TakoStreak invite link."
            status = nil
            return
        }
        error = nil
        if pendingInvite == token {
            Task { await loadPreview(token) }
        } else {
            invitePreview = nil
            pendingInvite = token
        }
        enteredLink = ""
    }

    private func clearInvite() {
        pendingInvite = nil
        invitePreview = nil
    }

    private func loadPreview(_ token: String) async {
        invitePreview = nil
        let result: Result<InvitePreview, Error>
        do {
            result = .success(try await client.invite(token))
        } catch {
            result = .failure(error)
        }
        guard pendingInvite == token, !Task.isCancelled else { return }
        invitePreview = (token, result)
    }

    private func load(clearError: Bool = true) async {
        if clearError { error = nil }
        do {
            let result = try await client.friends()
            if !Task.isCancelled { page = result }
        } catch {
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
    }

    private func respond(to request: ShareRequest, accept: Bool) async {
        await update {
            if accept {
                let token = client.tokens.token()
                let habit = try await client.acceptShare(request.id)
                guard token != nil, client.tokens.token() == token else { return }
                store.put(habit)
                await store.refresh()
                status = "\(habit.name) was added to Today."
            } else {
                try await client.declineShare(request.id)
                status = "Request declined."
            }
            await load(clearError: false)
        }
    }

    private func update(_ work: () async throws -> Void) async {
        guard !isUpdating else { return }
        isUpdating = true
        error = nil
        status = nil
        defer { isUpdating = false }
        do {
            try await work()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
