import Foundation
import Testing
@testable import TakoKit

@Suite("Account changes in flight")
struct SessionTests {
    private struct SigningInDuringRequest: Transport {
        let tokens: MemoryTokenStore
        let status: Int

        func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer first-account")
            tokens.save("second-account")
            let url = try #require(request.url)
            let response = try #require(HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil))
            return (Data(#"{"token":"rotated-first-account"}"#.utf8), response)
        }
    }

    @Test(arguments: [200, 401])
    func aLatePasswordResponseKeepsTheNewSession(status: Int) async {
        let tokens = MemoryTokenStore("first-account")
        let client = APIClient(
            baseURL: URL(string: "https://tako.test")!,
            tokens: tokens,
            transport: SigningInDuringRequest(tokens: tokens, status: status)
        )
        await #expect(throws: CancellationError.self) {
            try await client.changePassword(current: "old-password", new: "new-password")
        }
        #expect(tokens.token() == "second-account")
    }

    @Test func aLateDeletionResponseKeepsTheNewSession() async {
        let tokens = MemoryTokenStore("first-account")
        let client = APIClient(
            baseURL: URL(string: "https://tako.test")!,
            tokens: tokens,
            transport: SigningInDuringRequest(tokens: tokens, status: 204)
        )
        await #expect(throws: CancellationError.self) {
            try await client.deleteAccount(password: "old-password", confirm: nil)
        }
        #expect(tokens.token() == "second-account")
    }
}
