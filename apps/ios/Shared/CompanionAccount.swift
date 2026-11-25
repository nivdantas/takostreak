import Foundation
import TakoKit

/// The current account as seen by WidgetKit and App Intents. A timeline or
/// shortcut may outlive a sign-out, so verify its account before doing work.
struct CompanionAccount: Sendable {
    let cache: AccountCache
    private let token: String
    private let client: APIClient

    private static let transport: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForResource = 8
        return URLSession(configuration: configuration)
    }()

    static func current() -> Self? {
        let tokens = KeychainTokenStore()
        guard let token = tokens.token() else { return nil }
        let baseURL = TakoConfig.apiBaseURL
        return Self(
            cache: AccountCache(baseURL: baseURL, token: token),
            token: token,
            client: APIClient(baseURL: baseURL, tokens: tokens, transport: transport)
        )
    }

    var isCurrent: Bool { client.tokens.token() == token }

    var snapshot: Snapshot? {
        guard isCurrent else { return nil }
        return Snapshot.load(from: cache.snapshotFile)
    }

    @MainActor
    func refresh() async -> Snapshot? {
        guard isCurrent else { return nil }
        _ = await refreshedStore()
        return snapshot
    }

    enum CheckInResult {
        case done, alreadyDone, queued
    }

    enum CheckInError: LocalizedError {
        case signIn, habitMissing, refresh, retry

        var errorDescription: String? {
            switch self {
            case .signIn: "Sign in to TakoStreak first."
            case .habitMissing: "This habit is no longer available."
            case .refresh: "Open TakoStreak to load today's habits."
            case .retry: "Couldn't check in. Open TakoStreak and try again."
            }
        }
    }

    @MainActor
    func checkIn(id: Int) async throws -> CheckInResult {
        guard isCurrent else { throw CheckInError.signIn }
        let store = await refreshedStore()
        guard isCurrent else { throw CheckInError.signIn }
        guard snapshot != nil, store.today == Days.today(in: store.accountTimeZone) else { throw CheckInError.refresh }
        guard let habit = store.habit(id), !habit.archived else { throw CheckInError.habitMissing }

        let day = habit.today.day
        if !habit.today.done {
            guard await store.checkIn(habit, day: day, .init()) else {
                throw isCurrent ? CheckInError.retry : CheckInError.signIn
            }
        }
        guard isCurrent else { throw CheckInError.signIn }
        let queue = OfflineQueue(file: cache.queueFile)
        if await queue.pending.contains(where: { $0.habitId == id && $0.day == day }) {
            return .queued
        }
        return habit.today.done ? .alreadyDone : .done
    }

    @MainActor
    private func refreshedStore() async -> HabitStore {
        let store = HabitStore(client: client)
        await store.refresh()
        if store.hasLoaded, isCurrent,
           snapshot?.timeZoneID == nil || store.today != Days.today(in: store.accountTimeZone),
           let user = try? await client.usingSessionToken(token).currentUser(), isCurrent,
           let zone = TimeZone(identifier: user.timezone) {
            store.setTimeZone(zone)
        }
        return store
    }
}
