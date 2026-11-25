import Foundation

public enum APIError: Error, Sendable, Equatable, LocalizedError {
    /// The session is missing or no longer accepted; sign in again.
    case signedOut
    /// The server couldn't be reached.
    case offline
    /// The server refused the request with a message meant for people.
    case server(message: String, status: Int)
    /// The response didn't match what the app expects.
    case unexpected(String)

    public var errorDescription: String? {
        switch self {
        case .signedOut: "Please sign in again."
        case .offline: "Couldn't reach Tako. Check your connection and try again."
        case let .server(message, _): message
        case let .unexpected(detail): "Something went wrong. (\(detail))"
        }
    }
}

/// How requests leave the app. Tests replace it.
public protocol Transport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, URLResponse)
}

extension URLSession: Transport {
    public func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
        try await data(for: request)
    }
}

/// The Tako backend. Every call mirrors a route in apps/backend/src/routes.
public final class APIClient: Sendable {
    public static let sessionDidEnd = Notification.Name("TakoKit.sessionDidEnd")

    public let baseURL: URL
    public let tokens: TokenStore
    private let transport: Transport

    public init(baseURL: URL, tokens: TokenStore, transport: Transport = URLSession.shared) {
        self.baseURL = baseURL
        self.tokens = tokens
        self.transport = transport
    }

    private static let encoder = JSONEncoder()
    private static let decoder = JSONDecoder()

    private struct Empty: Decodable {}
    private struct ErrorBody: Decodable { var error: String? }

    @discardableResult
    func send<Response: Decodable>(
        _ method: String,
        _ path: String,
        body: (any Encodable)? = nil,
        as type: Response.Type = Response.self
    ) async throws -> Response {
        let data = try await raw(method, path, body: body)
        if Response.self == Empty.self || data.isEmpty, let empty = Empty() as? Response {
            return empty
        }
        do {
            return try Self.decoder.decode(Response.self, from: data)
        } catch {
            throw APIError.unexpected("\(Response.self): \(error)")
        }
    }

    func raw(_ method: String, _ path: String, body: (any Encodable)? = nil) async throws -> Data {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            throw APIError.unexpected("bad path \(path)")
        }
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let token = tokens.token()
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try Self.encoder.encode(body)
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch let error as URLError where error.code != .cancelled {
            throw APIError.offline
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpected("no HTTP response") }
        if http.statusCode == 401, let token {
            endSession(ifCurrent: token)
            throw APIError.signedOut
        }
        guard (200 ..< 300).contains(http.statusCode) else {
            let message = (try? Self.decoder.decode(ErrorBody.self, from: data))?.error
            throw APIError.server(message: message ?? "Something went wrong.", status: http.statusCode)
        }
        return data
    }

    private func discard(_ method: String, _ path: String, body: (any Encodable)? = nil) async throws {
        _ = try await raw(method, path, body: body)
    }

    // MARK: Accounts

    private struct TokenResponse: Decodable { var token: String }

    /// Signs in and stores the session.
    public func login(email: String, password: String, timezone: String? = nil) async throws {
        struct Body: Encodable { var email, password: String; var timezone: String? }
        let response: TokenResponse = try await send("POST", "/api/login", body: Body(email: email, password: password, timezone: timezone))
        try saveSession(response.token)
    }

    public func register(username: String, email: String, password: String, timezone: String = TimeZone.current.identifier) async throws {
        struct Body: Encodable { var username, email, password, timezone: String }
        try await discard("POST", "/api/register", body: Body(username: username, email: email, password: password, timezone: timezone))
    }

    /// Sign in with Apple from the app. `givenName`/`familyName` only arrive on the first sign-in.
    /// `rawNonce` is the value whose SHA-256 was set on the Apple ID request.
    public func signInWithApple(
        identityToken: String,
        authorizationCode: String?,
        rawNonce: String?,
        givenName: String?,
        familyName: String?,
        timezone: String = TimeZone.current.identifier
    ) async throws {
        struct Body: Encodable {
            var identityToken: String
            var authorizationCode: String?
            var nonce: String?
            var givenName: String?
            var familyName: String?
            var timezone: String
        }
        let response: TokenResponse = try await send(
            "POST", "/api/auth/apple",
            body: Body(
                identityToken: identityToken, authorizationCode: authorizationCode, nonce: rawNonce,
                givenName: givenName, familyName: familyName, timezone: timezone
            )
        )
        try saveSession(response.token)
    }

    public func signOut() { tokens.save(nil) }

    public var isSignedIn: Bool { tokens.token() != nil }

    public func usingSessionToken(_ token: String) -> APIClient {
        APIClient(baseURL: baseURL, tokens: MemoryTokenStore(token), transport: transport)
    }

    public func endSession(ifCurrent token: String) {
        guard tokens.token() == token else { return }
        tokens.save(nil)
        NotificationCenter.default.post(name: Self.sessionDidEnd, object: self)
    }

    private func saveSession(_ token: String) throws {
        tokens.save(token)
        guard tokens.token() == token else {
            throw APIError.unexpected("The session couldn't be saved in the Keychain.")
        }
    }

    public func currentUser() async throws -> User { try await send("GET", "/api/user") }

    public struct ProfileChanges: Encodable, Sendable {
        public var username: String?
        public var email: String?
        /// Required to change the email of an account that has a password.
        public var password: String?
        public var timezone: String?
        public init(username: String? = nil, email: String? = nil, password: String? = nil, timezone: String? = nil) {
            self.username = username
            self.email = email
            self.password = password
            self.timezone = timezone
        }
    }

    public func updateUser(_ changes: ProfileChanges) async throws -> User {
        try await withCurrentSession { session in
            try await session.send("PATCH", "/api/user", body: changes)
        }
    }

    /// Sets or changes the password. Other sessions end; this one keeps working.
    public func changePassword(current: String?, new password: String) async throws {
        struct Body: Encodable { var current: String?; var password: String }
        _ = try await withCurrentSession { session -> TokenResponse in
            try await session.send("POST", "/api/user/password", body: Body(current: current, password: password))
        } apply: { response in
            try saveSession(response.token)
        }
    }

    /// Every habit, check-in and note, as the JSON file the server prepares.
    public func exportAccount() async throws -> Data { try await raw("GET", "/api/user/export") }

    /// Deletes the account. Password accounts send the password; others send "DELETE".
    public func deleteAccount(password: String?, confirm: String?) async throws {
        struct Body: Encodable { var password: String?; var confirm: String? }
        try await withCurrentSession { session in
            try await session.discard("DELETE", "/api/user", body: Body(password: password, confirm: confirm))
        } apply: { _ in
            tokens.save(nil)
        }
    }

    /// A late response must never overwrite the credentials of a newer session.
    private func withCurrentSession<Response>(
        _ operation: (APIClient) async throws -> Response,
        apply: (Response) throws -> Void = { _ in }
    ) async throws -> Response {
        guard let token = tokens.token() else { throw APIError.signedOut }
        do {
            let response = try await operation(usingSessionToken(token))
            guard tokens.token() == token else { throw CancellationError() }
            try apply(response)
            return response
        } catch APIError.signedOut {
            guard tokens.token() == token else { throw CancellationError() }
            endSession(ifCurrent: token)
            throw APIError.signedOut
        }
    }

    // MARK: Habits

    public func habits(archived: Bool = false) async throws -> HabitsPage {
        try await send("GET", archived ? "/api/habits?archived=1" : "/api/habits")
    }

    public func habit(_ id: Int) async throws -> HabitDetail { try await send("GET", "/api/habits/\(id)") }

    public func createHabit(_ input: HabitInput) async throws -> Habit { try await send("POST", "/api/habits", body: input) }

    public func updateHabit(_ id: Int, _ input: HabitInput) async throws -> Habit {
        try await send("PATCH", "/api/habits/\(id)", body: input)
    }

    public func deleteHabit(_ id: Int) async throws { try await discard("DELETE", "/api/habits/\(id)") }

    public func reorderHabits(_ ids: [Int]) async throws {
        struct Body: Encodable { var ids: [Int] }
        try await discard("PUT", "/api/habits/order", body: Body(ids: ids))
    }

    public struct Progress: Codable, Sendable, Hashable {
        public var count: Int?
        public var note: String?
        public init(count: Int? = nil, note: String? = nil) {
            self.count = count
            self.note = note
        }
    }

    /// Sets a day's progress. Empty progress marks the day done; `count: 0` clears it but keeps a note.
    public func checkIn(_ id: Int, day: String, _ progress: Progress = Progress()) async throws -> Habit {
        try await send("PUT", "/api/habits/\(id)/checkins/\(day)", body: progress)
    }

    public func clearCheckIn(_ id: Int, day: String) async throws -> Habit {
        try await send("DELETE", "/api/habits/\(id)/checkins/\(day)")
    }

    public func share(_ id: Int, with friendId: Int) async throws {
        struct Body: Encodable { var friendId: Int }
        try await discard("POST", "/api/habits/\(id)/share", body: Body(friendId: friendId))
    }

    public func leaveShare(_ id: Int) async throws -> Habit { try await send("DELETE", "/api/habits/\(id)/share") }

    // MARK: Friends

    public func friends() async throws -> FriendsPage { try await send("GET", "/api/friends") }

    public func createInvite() async throws -> Invite { try await send("POST", "/api/friends/invites") }

    public func invite(_ token: String) async throws -> InvitePreview {
        try await send("GET", "/api/friends/invites/\(Self.escape(token))")
    }

    public func acceptInvite(_ token: String) async throws -> Friend {
        struct Response: Decodable { var friend: Friend }
        let response: Response = try await send("POST", "/api/friends/invites/\(Self.escape(token))/accept")
        return response.friend
    }

    public func removeFriend(_ id: Int) async throws { try await discard("DELETE", "/api/friends/\(id)") }

    public func acceptShare(_ requestId: Int) async throws -> Habit {
        try await send("POST", "/api/friends/requests/\(requestId)/accept")
    }

    public func declineShare(_ requestId: Int) async throws { try await discard("DELETE", "/api/friends/requests/\(requestId)") }

    private static func escape(_ token: String) -> String {
        token.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? token
    }

    /// The invite token in a link like `https://…/invite/<token>` or `takostreak://invite/<token>`.
    public static func inviteToken(from url: URL) -> String? {
        let parts = url.pathComponents.filter { $0 != "/" }
        if url.scheme == "takostreak", url.host == "invite", let token = parts.first { return token }
        if let index = parts.firstIndex(of: "invite"), index + 1 < parts.count { return parts[index + 1] }
        return nil
    }
}
