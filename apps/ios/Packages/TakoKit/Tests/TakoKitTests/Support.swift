import Foundation
import Testing
@testable import TakoKit

enum Fixture {
    static func data(_ name: String) throws -> Data {
        let url = try #require(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
        return try Data(contentsOf: url)
    }

    static func decode<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
        try JSONDecoder().decode(T.self, from: data(name))
    }

    static func habits() throws -> [Habit] { try decode(HabitsPage.self, "habits").habits }
}

/// A fake network: answers each request from a script, and records them.
final class ScriptedTransport: Transport, @unchecked Sendable {
    struct Reply {
        var status: Int
        var body: Data
    }

    private let lock = NSLock()
    private var replies: [(match: (URLRequest) -> Bool, reply: Reply?)] = []
    private(set) var requests: [URLRequest] = []

    /// A nil reply simulates having no connection.
    func on(_ method: String, _ path: String, status: Int = 200, json: Data? = nil) {
        lock.withLock {
            replies.append((
                { $0.httpMethod == method && $0.url?.path == path },
                json.map { Reply(status: status, body: $0) } ?? (status == 0 ? nil : Reply(status: status, body: Data()))
            ))
        }
    }

    func offline(_ method: String, _ path: String) { on(method, path, status: 0) }

    func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
        let reply: Reply?? = lock.withLock {
            requests.append(request)
            guard let index = replies.firstIndex(where: { $0.match(request) }) else { return .none }
            return .some(replies.remove(at: index).reply)
        }
        guard case let .some(found) = reply else {
            throw URLError(.badServerResponse, userInfo: [NSLocalizedDescriptionKey: "No scripted reply for \(request.httpMethod ?? "") \(request.url?.path ?? "")"])
        }
        guard let found else { throw URLError(.notConnectedToInternet) }
        let response = HTTPURLResponse(url: request.url!, statusCode: found.status, httpVersion: nil, headerFields: nil)!
        return (found.body, response)
    }

    func body<T: Decodable>(_ index: Int, as type: T.Type) throws -> T {
        try JSONDecoder().decode(T.self, from: requests[index].httpBody ?? Data())
    }
}

func encoded<T: Encodable>(_ value: T) -> Data { try! JSONEncoder().encode(value) }

func temporaryFile(_ name: String = UUID().uuidString) -> URL {
    FileManager.default.temporaryDirectory.appendingPathComponent("takokit-tests").appendingPathComponent(name + ".json")
}

func client(_ transport: ScriptedTransport, token: String? = "token") -> APIClient {
    APIClient(baseURL: URL(string: "http://tako.test")!, tokens: MemoryTokenStore(token), transport: transport)
}
