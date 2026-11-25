import CryptoKit
import Foundation
import Security

/// Where the session token lives.
public protocol TokenStore: Sendable {
    func token() -> String?
    func save(_ token: String?)
}

/// The session in the Keychain. With an access group, the widget and Siri
/// intents can use the same session as the app.
public struct KeychainTokenStore: TokenStore {
    public let service: String
    public let accessGroup: String?
    private let account = "session"

    public init(service: String = TakoConfig.keychainService, accessGroup: String? = TakoConfig.keychainAccessGroup) {
        self.service = service
        self.accessGroup = accessGroup
    }

    private var query: [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        if let accessGroup { query[kSecAttrAccessGroup as String] = accessGroup }
        return query
    }

    public func token() -> String? {
        var query = query
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data
        else { return nil }
        return String(data: data, encoding: .utf8)
    }

    public func save(_ token: String?) {
        SecItemDelete(query as CFDictionary)
        guard let token, let data = token.data(using: .utf8) else { return }
        var item = query
        item[kSecValueData as String] = data
        // Readable by the widget after the first unlock, never synced off the device.
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(item as CFDictionary, nil)
    }
}

/// For previews and tests.
public final class MemoryTokenStore: TokenStore, @unchecked Sendable {
    private let lock = NSLock()
    private var value: String?

    public init(_ token: String? = nil) { value = token }

    public func token() -> String? { lock.withLock { value } }
    public func save(_ token: String?) { lock.withLock { value = token } }
}

/// App-wide identifiers. Change these together with the Xcode project's
/// bundle identifiers, App Group and keychain group.
public enum TakoConfig {
    public static let appGroup = "group.app.takostreak"
    public static let keychainService = "app.takostreak.session"
    /// Set from the `TakoKeychainGroup` Info.plist key (it needs the team prefix).
    public static var keychainAccessGroup: String? {
        Bundle.main.object(forInfoDictionaryKey: "TakoKeychainGroup") as? String
    }

    /// The backend, from the `TakoAPIURL` Info.plist key.
    public static var apiBaseURL: URL {
        if let value = Bundle.main.object(forInfoDictionaryKey: "TakoAPIURL") as? String,
           let url = URL(string: value), !value.isEmpty {
            return url
        }
        return URL(string: "http://localhost:8000")!
    }

    /// Where the app and its widget share files.
    public static var sharedDirectory: URL {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)
            ?? FileManager.default.temporaryDirectory.appendingPathComponent("TakoShared", isDirectory: true)
    }
}

/// Nonces for Sign in with Apple: the request carries the hash, the server checks the raw value.
public enum AppleNonce {
    public static func make(length: Int = 32) -> String {
        let characters = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-._")
        var generator = SystemRandomNumberGenerator()
        return String((0 ..< length).map { _ in characters.randomElement(using: &generator)! })
    }

    public static func sha256(_ raw: String) -> String {
        SHA256.hash(data: Data(raw.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
