import Foundation
import Observation
import TakoKit

enum AppTab { case today, friends, settings }

@MainActor
@Observable
final class AppModel {
    let client: APIClient
    let session: Session
    let store: HabitStore

    var tab: AppTab = .today
    var path: [HabitDestination] = []
    var pendingInvite: String?
    private(set) var isClearingSession = false

    @ObservationIgnored private var reminderTask: Task<Void, Never>?
    @ObservationIgnored private var refreshToken: String?

    init(client: APIClient = APIClient(baseURL: TakoConfig.apiBaseURL, tokens: KeychainTokenStore())) {
        self.client = client
        session = Session(client: client)
        store = HabitStore(client: client)
        store.onFeedback = { FeedbackPlayer.shared.play($0) }
        store.onChange = { [weak self] habits in
            WidgetRefresh.reload()
            self?.updateReminders(for: habits)
        }
    }

    var timezone: TimeZone {
        session.user.flatMap { TimeZone(identifier: $0.timezone) } ?? store.accountTimeZone
    }

    func refresh() async {
        guard let token = client.tokens.token(), refreshToken != token else { return }
        refreshToken = token
        defer { if refreshToken == token { refreshToken = nil } }

        await session.load()
        guard client.tokens.token() == token, !Task.isCancelled else { return }
        if let id = session.user?.timezone, let zone = TimeZone(identifier: id) {
            store.setTimeZone(zone)
        }
        await store.refresh()
    }

    func sessionChanged() async {
        if session.isSignedIn {
            if pendingInvite != nil { tab = .friends }
            await refresh()
        } else {
            isClearingSession = true
            defer { isClearingSession = false }
            path = []
            tab = .today
            reminderTask?.cancel()
            Reminders.cancelAll()
            await store.reset()
        }
    }

    func sessionExpired() {
        guard session.isSignedIn, !client.isSignedIn else { return }
        session.sessionEnded()
        session.message = APIError.signedOut.errorDescription
    }

    func synchronizeWhileActive() async {
        guard session.isSignedIn else { return }
        await refresh()
        while !Task.isCancelled, session.isSignedIn {
            do { try await Task.sleep(for: .seconds(30)) }
            catch { return }
            if !store.hasLoaded || store.pendingCount > 0 || store.today != Days.today(in: timezone) {
                await refresh()
            }
        }
    }

    func open(_ url: URL) {
        if let invite = APIClient.inviteToken(from: url) {
            pendingInvite = invite
            if session.isSignedIn { tab = .friends }
            return
        }
        guard url.scheme == "takostreak", session.isSignedIn else { return }
        switch url.host {
        case "today":
            tab = .today
            path = []
        case "habit":
            if let last = url.pathComponents.last, let id = Int(last), id > 0 {
                tab = .today
                path = [.detail(id)]
            }
        default:
            break
        }
    }

    private func updateReminders(for habits: [Habit]) {
        reminderTask?.cancel()
        guard session.isSignedIn else { return }
        let timezone = timezone
        reminderTask = Task {
            await Reminders.schedule(for: habits, timeZone: timezone)
        }
    }
}
