import Foundation

// Mirrors apps/backend/src/habit-view.ts and apps/frontend/api/api.ts.
// Unknown enum values from a newer server decode to a safe default.

public enum ScheduleKind: String, Codable, Sendable, CaseIterable, Hashable {
    case daily, weekdays, weekly
}

public enum DayStatus: String, Codable, Sendable, Hashable {
    case done, partial, missed, frozen, off, pending

    public init(from decoder: Decoder) throws {
        self = DayStatus(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .off
    }
}

public enum Stage: String, Codable, Sendable, CaseIterable, Hashable {
    case hatchling, sprout, tako, grand, legend

    public init(from decoder: Decoder) throws {
        self = Stage(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .hatchling
    }
}

public enum Personality: String, Codable, Sendable, CaseIterable, Hashable {
    case cheerful, calm, cheeky, sleepy

    public init(from decoder: Decoder) throws {
        self = Personality(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .cheerful
    }
}

public enum StreakUnit: String, Codable, Sendable, Hashable {
    case day, week

    public init(from decoder: Decoder) throws {
        self = StreakUnit(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .day
    }
}

public struct Schedule: Codable, Sendable, Hashable {
    public var kind: ScheduleKind
    /// Weekdays for `.weekdays`: 0 is Sunday, 6 is Saturday.
    public var days: [Int]
    /// Days per week for `.weekly`.
    public var target: Int

    public init(kind: ScheduleKind = .daily, days: [Int] = [1, 2, 3, 4, 5], target: Int = 3) {
        self.kind = kind
        self.days = days
        self.target = target
    }
}

/// The parts of a Tako its owner chooses.
public struct PetLook: Codable, Sendable, Hashable {
    public var name: String
    public var color: String
    public var pattern: String
    public var accessory: String
    public var personality: Personality

    public init(
        name: String = "Tako",
        color: String = "peach",
        pattern: String = "plain",
        accessory: String = "none",
        personality: Personality = .cheerful
    ) {
        self.name = name
        self.color = color
        self.pattern = pattern
        self.accessory = accessory
        self.personality = personality
    }
}

/// A Tako as the server reports it: its look plus how far it has grown.
public struct Pet: Codable, Sendable, Hashable {
    public var name: String
    public var color: String
    public var pattern: String
    public var accessory: String
    public var personality: Personality
    public var level: Int
    public var stage: Stage
    /// Days ever completed.
    public var total: Int
    /// Days needed for the current level.
    public var current: Int
    /// Days needed for the next level, or nil at the top level.
    public var next: Int?

    public var look: PetLook {
        PetLook(name: name, color: color, pattern: pattern, accessory: accessory, personality: personality)
    }

    /// 0…1 progress toward the next level.
    public var progress: Double {
        guard let next, next > current else { return 1 }
        return min(1, max(0, Double(total - current) / Double(next - current)))
    }
}

public struct DayState: Codable, Sendable, Hashable {
    public var day: String
    public var status: DayStatus
    public var count: Int
}

public struct TodayState: Codable, Sendable, Hashable {
    public var day: String
    public var scheduled: Bool
    public var count: Int
    public var done: Bool
    public var note: String
}

public struct WeekProgress: Codable, Sendable, Hashable {
    public var done: Int
    public var target: Int
}

public struct Milestone: Codable, Sendable, Hashable {
    public var threshold: Int
    public var reached: Bool
}

public struct ShareMember: Codable, Sendable, Hashable, Identifiable {
    public var userId: Int
    public var username: String
    public var doneToday: Bool
    public var pet: Pet
    public var id: Int { userId }
}

public struct SharedStreak: Codable, Sendable, Hashable {
    public var id: Int
    public var streak: Int
    public var best: Int
    public var unit: StreakUnit
    public var doneToday: Bool
    public var members: [ShareMember]
}

public struct Habit: Codable, Sendable, Hashable, Identifiable {
    public var id: Int
    public var name: String
    public var emoji: String
    public var position: Int
    public var archived: Bool
    public var schedule: Schedule
    public var goal: Int
    public var unit: String
    /// `HH:mm` in the user's time zone, or nil for no reminder.
    public var reminderTime: String?
    public var pet: Pet
    public var streak: Int
    public var best: Int
    public var streakUnit: StreakUnit
    public var freezes: Int
    public var total: Int
    public var today: TodayState
    public var week: WeekProgress?
    /// The most recent days, oldest first, ending today.
    public var days: [DayState]
    public var milestones: [Milestone]
    public var share: SharedStreak?

    public var isCounted: Bool { goal > 1 }
}

public struct WeekStat: Codable, Sendable, Hashable {
    public var start: String
    public var done: Int
}

public struct HabitStats: Codable, Sendable, Hashable {
    public var completion30: Double?
    public var weeks: [WeekStat]
}

public struct HabitNote: Codable, Sendable, Hashable, Identifiable {
    public var day: String
    public var note: String
    public var count: Int
    public var id: String { day }
}

/// A habit with a year of days, stats and notes.
public struct HabitDetail: Decodable, Sendable, Hashable {
    public var habit: Habit
    public var stats: HabitStats
    public var notes: [HabitNote]

    private enum Keys: String, CodingKey { case stats, notes }

    public init(from decoder: Decoder) throws {
        habit = try Habit(from: decoder)
        let container = try decoder.container(keyedBy: Keys.self)
        stats = try container.decode(HabitStats.self, forKey: .stats)
        notes = try container.decode([HabitNote].self, forKey: .notes)
    }
}

public struct HabitsPage: Decodable, Sendable {
    public var today: String
    public var habits: [Habit]
}

/// Fields to create or change a habit. Only fields that are set are sent.
public struct HabitInput: Encodable, Sendable, Equatable {
    public var name: String?
    public var emoji: String?
    public var schedule: Schedule?
    public var goal: Int?
    public var unit: String?
    /// `.some(nil)` removes the reminder.
    public var reminderTime: String??
    public var pet: PetChanges?
    public var archived: Bool?

    public struct PetChanges: Encodable, Sendable, Equatable {
        public var name: String?
        public var color: String?
        public var pattern: String?
        public var accessory: String?
        public var personality: Personality?

        public init(look: PetLook) {
            name = look.name
            color = look.color
            pattern = look.pattern
            accessory = look.accessory
            personality = look.personality
        }

        public init() {}
    }

    public init() {}

    private enum Keys: String, CodingKey {
        case name, emoji, schedule, goal, unit, reminderTime, pet, archived
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: Keys.self)
        try container.encodeIfPresent(name, forKey: .name)
        try container.encodeIfPresent(emoji, forKey: .emoji)
        try container.encodeIfPresent(schedule, forKey: .schedule)
        try container.encodeIfPresent(goal, forKey: .goal)
        try container.encodeIfPresent(unit, forKey: .unit)
        if let reminderTime {
            if let time = reminderTime { try container.encode(time, forKey: .reminderTime) }
            else { try container.encodeNil(forKey: .reminderTime) }
        }
        try container.encodeIfPresent(pet, forKey: .pet)
        try container.encodeIfPresent(archived, forKey: .archived)
    }
}

public struct Providers: Codable, Sendable, Hashable {
    public var google: Bool
    public var apple: Bool
}

public struct User: Codable, Sendable, Hashable {
    public var id: Int
    public var username: String
    /// Nil when Apple hid the address.
    public var email: String?
    public var timezone: String
    public var hasPassword: Bool
    public var providers: Providers
}

public struct Friend: Codable, Sendable, Hashable, Identifiable {
    public var id: Int
    public var username: String
}

public struct ShareRequest: Codable, Sendable, Hashable, Identifiable {
    public struct Summary: Codable, Sendable, Hashable {
        public var name: String
        public var emoji: String
        public var goal: Int
        public var unit: String
    }

    public var id: Int
    public var from: Friend
    public var habit: Summary
}

public struct FriendsPage: Codable, Sendable, Hashable {
    public var friends: [Friend]
    public var requests: [ShareRequest]
}

public struct Invite: Codable, Sendable, Hashable {
    public var token: String
    public var url: URL
    public var expiresAt: String
}

public struct InvitePreview: Codable, Sendable, Hashable {
    public var from: Friend
    /// True when the invite is the signed-in user's own.
    public var isOwn: Bool

    private enum CodingKeys: String, CodingKey {
        case from
        case isOwn = "self"
    }
}
