import Foundation
import CryptoKit

/// What the widget and Siri see: the latest habits, written by the app after
/// every change and read without touching the network.
public struct Snapshot: Codable, Sendable, Hashable {
    public var savedAt: Date
    public var today: String
    public var habits: [Habit]
    public var timeZoneID: String?

    public init(savedAt: Date = Date(), today: String, habits: [Habit], timeZoneID: String? = nil) {
        self.savedAt = savedAt
        self.today = today
        self.habits = habits
        self.timeZoneID = timeZoneID
    }

    public static var file: URL { TakoConfig.sharedDirectory.appendingPathComponent("snapshot.json") }

    public static func load(from file: URL = Snapshot.file) -> Snapshot? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    public func save(to file: URL = Snapshot.file) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(self).write(to: file, options: .atomic)
    }

    /// The snapshot is from an earlier day: today's progress is unknown.
    public var timeZone: TimeZone { timeZoneID.flatMap(TimeZone.init(identifier:)) ?? .current }
    public var isStale: Bool { today != Days.today(in: timeZone) }

    /// Habits due today, in the user's order.
    public var dueToday: [Habit] { habits.filter { $0.today.scheduled || $0.today.done } }

    /// Estimate the new day from the cached schedules until the server is reachable.
    func advanced(to day: String) -> Snapshot {
        guard day > today else { return self }
        return Snapshot(savedAt: savedAt, today: day, habits: habits.map { $0.advanced(to: day) }, timeZoneID: timeZoneID)
    }
}

extension Habit {
    fileprivate func advanced(to day: String) -> Habit {
        var habit = self
        guard day > today.day else { return habit }

        let oldMonday = Days.shift(today.day, by: -((Days.weekday(today.day) + 6) % 7))
        let newMonday = Days.shift(day, by: -((Days.weekday(day) + 6) % 7))
        let isWeekly = schedule.kind == .weekly
        if isWeekly {
            habit.week = WeekProgress(done: oldMonday == newMonday ? week?.done ?? 0 : 0, target: schedule.target)
            if let old = Days.date(oldMonday), let new = Days.date(newMonday), new > old, habit.streak > 0 {
                let weeksPassed = Int(new.timeIntervalSince(old) / 604_800)
                let lastWeekComplete = (week?.done ?? 0) >= (week?.target ?? schedule.target)
                let missedWeeks = max(0, weeksPassed - (lastWeekComplete ? 1 : 0))
                if missedWeeks > habit.freezes { habit.streak = 0 }
                habit.freezes = max(0, habit.freezes - missedWeeks)
            }
        }
        let due = isWeekly ? (habit.week?.done ?? 0) < schedule.target : isScheduled(on: day)

        let span = max(7, days.count)
        let earliest = Days.shift(day, by: 1 - span)
        let history = Dictionary(days.map { ($0.day, $0) }, uniquingKeysWith: { _, latest in latest })
        let simulationStart = max(today.day, Days.shift(earliest, by: -21))
        if simulationStart > today.day, !isWeekly, schedule.kind == .daily || !schedule.days.isEmpty {
            habit.streak = 0
            habit.freezes = 0
        }

        var newDays = days.filter { $0.day >= earliest && $0.day < today.day }
        var cursor = simulationStart
        while cursor < day {
            let count = history[cursor]?.count ?? 0
            let scheduled = cursor == today.day ? today.scheduled : isScheduled(on: cursor)
            let status: DayStatus
            if cursor == today.day, today.done {
                status = .done
            } else if isWeekly {
                status = count > 0 ? .partial : .off
            } else if !scheduled {
                status = .off
            } else if habit.freezes > 0, habit.streak > 0 {
                habit.freezes -= 1
                status = .frozen
            } else {
                habit.streak = 0
                status = count > 0 ? .partial : .missed
            }
            if cursor >= earliest { newDays.append(DayState(day: cursor, status: status, count: count)) }
            let next = Days.shift(cursor, by: 1)
            guard next > cursor else { break }
            cursor = next
        }
        newDays.append(DayState(day: day, status: due || isWeekly ? .pending : .off, count: 0))

        habit.days = newDays
        habit.today = TodayState(day: day, scheduled: due, count: 0, done: false, note: "")
        if var share = habit.share {
            share.doneToday = false
            for index in share.members.indices { share.members[index].doneToday = false }
            habit.share = share
        }
        return habit
    }

    private func isScheduled(on day: String) -> Bool {
        schedule.kind != .weekdays || schedule.days.contains(Days.weekday(day))
    }
}

/// On-device storage for one account on one backend. The ID read from the
/// token only selects a cache directory. The backend verifies the token.
public struct AccountCache: Sendable, Equatable {
    public let identifier: String
    private let directory: URL

    public init(baseURL: URL, token: String, directory: URL = TakoConfig.sharedDirectory) {
        let account: String
        if let id = Self.userID(from: token) {
            account = "user:\(id)"
        } else {
            account = "session:\(token)"
        }
        let digest = SHA256.hash(data: Data("\(Self.origin(for: baseURL))\n\(account)".utf8))
        identifier = digest.map { String(format: "%02x", $0) }.joined()
        self.directory = directory.appendingPathComponent(identifier, isDirectory: true)
    }

    public var snapshotFile: URL { directory.appendingPathComponent("snapshot.json") }
    public var queueFile: URL { directory.appendingPathComponent("pending-checkins.json") }

    private static func origin(for baseURL: URL) -> String {
        guard var origin = URLComponents(url: baseURL, resolvingAgainstBaseURL: true) else { return baseURL.absoluteString }
        origin.scheme = origin.scheme?.lowercased()
        origin.host = origin.host?.lowercased()
        if (origin.scheme == "https" && origin.port == 443) || (origin.scheme == "http" && origin.port == 80) {
            origin.port = nil
        }
        origin.path = ""
        origin.query = nil
        origin.fragment = nil
        return origin.string ?? baseURL.absoluteString
    }

    private static func userID(from token: String) -> Int? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var payload = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        payload += String(repeating: "=", count: (4 - payload.count % 4) % 4)
        guard let data = Data(base64Encoded: payload) else { return nil }
        struct Claims: Decodable { let id: Int }
        return (try? JSONDecoder().decode(Claims.self, from: data))?.id
    }
}
