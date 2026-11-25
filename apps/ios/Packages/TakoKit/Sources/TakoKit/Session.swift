import Foundation
import Observation

/// Who is signed in, and the account actions in Settings.
@MainActor
@Observable
public final class Session {
    public private(set) var user: User?
    public private(set) var isSignedIn: Bool
    public var message: String?

    @ObservationIgnored public let client: APIClient
    @ObservationIgnored private var revision = 0

    public init(client: APIClient) {
        self.client = client
        isSignedIn = client.isSignedIn
    }

    /// Loads the server profile, including the account's chosen time zone.
    public func load() async {
        guard let token = client.tokens.token() else {
            isSignedIn = false
            return
        }
        let started = revision
        do {
            let user = try await client.currentUser()
            guard revision == started, client.tokens.token() == token else { return }
            self.user = user
            message = nil
        } catch {
            guard revision == started, client.tokens.token() == token || !client.isSignedIn else { return }
            fail(error)
        }
    }

    public func signIn(email: String, password: String) async -> Bool {
        await attempt { try await self.client.login(email: email, password: password) }
    }

    /// Creates the account, then signs in with it.
    public func register(name: String, email: String, password: String) async -> Bool {
        await attempt {
            try await self.client.register(username: name, email: email, password: password)
            try await self.client.login(email: email, password: password)
        }
    }

    public func signInWithApple(
        identityToken: String,
        authorizationCode: String?,
        rawNonce: String?,
        givenName: String?,
        familyName: String?
    ) async -> Bool {
        await attempt {
            try await self.client.signInWithApple(
                identityToken: identityToken,
                authorizationCode: authorizationCode,
                rawNonce: rawNonce,
                givenName: givenName,
                familyName: familyName
            )
        }
    }

    public func update(_ changes: APIClient.ProfileChanges) async -> Bool {
        let started = revision
        do {
            let updated = try await client.updateUser(changes)
            guard revision == started else { return false }
            user = updated
            message = nil
            return true
        } catch {
            if revision == started { fail(error) }
            return false
        }
    }

    public func changePassword(current: String?, new password: String) async -> Bool {
        let started = revision
        do {
            try await client.changePassword(current: current, new: password)
            guard revision == started else { return false }
            if var user { user.hasPassword = true; self.user = user }
            message = nil
            return true
        } catch {
            if revision == started { fail(error) }
            return false
        }
    }

    public func deleteAccount(password: String?, confirm: String?) async -> Bool {
        let started = revision
        do {
            try await client.deleteAccount(password: password, confirm: confirm)
            guard revision == started else { return false }
            sessionEnded()
            message = nil
            return true
        } catch {
            if revision == started { fail(error) }
            return false
        }
    }

    public func signOut() {
        client.signOut()
        sessionEnded()
        message = nil
    }

    /// Call when the server reports the session ended.
    public func sessionEnded() {
        revision += 1
        user = nil
        isSignedIn = false
    }

    private func attempt(_ work: @escaping () async throws -> Void) async -> Bool {
        do {
            try await work()
            isSignedIn = true
            message = nil
            await load()
            return isSignedIn
        } catch {
            fail(error)
            return false
        }
    }

    private func fail(_ error: Error) {
        if case APIError.signedOut = error { sessionEnded() }
        message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
}
