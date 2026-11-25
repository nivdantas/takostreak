import Foundation

/// Everything a Tako can look like, mirroring apps/frontend/src/lib/tako.ts
/// and apps/backend/src/tako.ts (the server enforces the unlock levels).
public enum Catalog {
    public struct Color: Sendable, Hashable, Identifiable {
        public let id: String
        public let label: String
        /// sRGB hex without the `#`.
        public let hex: String
    }

    public struct Unlockable: Sendable, Hashable, Identifiable {
        public let id: String
        public let label: String
        public let level: Int
    }

    public struct PersonalityInfo: Sendable, Hashable, Identifiable {
        public let id: Personality
        public let label: String
        public let blurb: String
    }

    public static let colors: [Color] = [
        Color(id: "peach", label: "Peach", hex: "f6a286"),
        Color(id: "coral", label: "Coral", hex: "f98062"),
        Color(id: "rose", label: "Rose", hex: "f2a7bb"),
        Color(id: "lilac", label: "Lilac", hex: "c7b5e6"),
        Color(id: "sky", label: "Sky", hex: "9fcbee"),
        Color(id: "mint", label: "Mint", hex: "9fd9b6"),
        Color(id: "butter", label: "Butter", hex: "f6d67a"),
        Color(id: "cocoa", label: "Cocoa", hex: "c49a80"),
    ]

    /// A Tako's skin; unknown colours fall back to Tako's own peach.
    public static func color(_ id: String) -> Color {
        colors.first { $0.id == id } ?? colors[0]
    }

    public static let patterns: [Unlockable] = [
        Unlockable(id: "plain", label: "Plain", level: 1),
        Unlockable(id: "freckles", label: "Freckles", level: 1),
        Unlockable(id: "spots", label: "Spots", level: 3),
        Unlockable(id: "stripes", label: "Stripes", level: 5),
    ]

    public static let accessories: [Unlockable] = [
        Unlockable(id: "none", label: "None", level: 1),
        Unlockable(id: "bow", label: "Bow", level: 2),
        Unlockable(id: "leaf", label: "Leaf", level: 3),
        Unlockable(id: "cap", label: "Cap", level: 4),
        Unlockable(id: "glasses", label: "Glasses", level: 5),
        Unlockable(id: "scarf", label: "Scarf", level: 6),
        Unlockable(id: "flower", label: "Flower", level: 7),
        Unlockable(id: "crown", label: "Crown", level: 9),
    ]

    public static let personalities: [PersonalityInfo] = [
        PersonalityInfo(id: .cheerful, label: "Cheerful", blurb: "Celebrates everything."),
        PersonalityInfo(id: .calm, label: "Calm", blurb: "Gentle, no pressure."),
        PersonalityInfo(id: .cheeky, label: "Cheeky", blurb: "Teases you into it."),
        PersonalityInfo(id: .sleepy, label: "Sleepy", blurb: "Yawns, but shows up."),
    ]

    /// Completed days needed to reach each level, starting at level 1.
    public static let levels = [0, 3, 7, 14, 30, 60, 100, 180, 365]

    /// How big each stage is drawn, relative to a grown Tako.
    public static func scale(_ stage: Stage) -> Double {
        switch stage {
        case .hatchling: 0.74
        case .sprout: 0.84
        case .tako: 0.92
        case .grand, .legend: 1
        }
    }

    public static func label(_ stage: Stage) -> String {
        switch stage {
        case .hatchling: "Hatchling"
        case .sprout: "Sprout"
        case .tako: "Tako"
        case .grand: "Grand Tako"
        case .legend: "Legend"
        }
    }

    /// Looks that unlock exactly at `level`, for the level-up moment.
    public static func unlocks(at level: Int) -> [Unlockable] {
        (accessories + patterns).filter { $0.level == level && $0.level > 1 }
    }

    public static let emojis = [
        "🐙", "📚", "💧", "🏃", "🧘", "🎸", "✍️", "🥦",
        "💤", "🦷", "🧹", "💊", "🚶", "🍎", "🎨", "💻",
        "🌱", "☀️", "🧠", "🏋️", "🚴", "🙏", "📵", "💰",
    ]
}

public enum Mood: String, Sendable, Hashable, CaseIterable {
    case idle, happy, shy, sleepy, sad
}

extension Habit {
    /// How this habit's Tako feels about today.
    public var mood: Mood {
        if today.done { return .happy }
        if !today.scheduled { return .sleepy }
        if days.count >= 2, days[days.count - 2].status == .missed, streak == 0 { return .sad }
        return .idle
    }

    /// "Every day", "3× a week", "Weekdays", "Mon · Wed · Fri".
    public var scheduleDescription: String {
        switch schedule.kind {
        case .daily: return "Every day"
        case .weekly: return "\(schedule.target)× a week"
        case .weekdays:
            if Set(schedule.days) == [1, 2, 3, 4, 5] { return "Weekdays" }
            return schedule.days.sorted().map { Days.shortWeekdays[$0] }.joined(separator: " · ")
        }
    }

    /// What Tako says today, steady for the day so it doesn't flicker.
    public var line: String {
        TakoLines.line(pet.personality, mood, seed: id + (Int(today.day.suffix(2)) ?? 0))
    }
}

public func unitLabel(_ unit: StreakUnit, _ count: Int) -> String {
    "\(count) \(unit.rawValue)\(count == 1 ? "" : "s")"
}

public enum TakoLines {
    private static let lines: [Personality: [Mood: [String]]] = [
        .cheerful: [
            .idle: ["Ready when you are!", "Today's a good day for it!", "Let's do this together!"],
            .happy: ["We did it! 🎉", "Look at us go!", "Best. Day. Ever."],
            .sleepy: ["Rest day! Enjoy it.", "No plans today. Snacks?"],
            .sad: ["It's okay! Fresh start today.", "Missed one. We bounce back!"],
            .shy: ["Not peeking!"],
        ],
        .calm: [
            .idle: ["Whenever you're ready.", "One small step is enough."],
            .happy: ["Nicely done.", "That felt good, didn't it?"],
            .sleepy: ["A quiet day. That's fine too."],
            .sad: ["Yesterday is gone. Today is here."],
            .shy: ["Eyes closed."],
        ],
        .cheeky: [
            .idle: ["I'm watching you. 👀", "Tick tock…", "Bet you won't. (Prove me wrong.)"],
            .happy: ["Fine, I'm impressed.", "Show-off. 😏"],
            .sleepy: ["Day off? Lucky you."],
            .sad: ["We don't talk about yesterday."],
            .shy: ["I would never look. Probably."],
        ],
        .sleepy: [
            .idle: ["*yawn* …now?", "Five more minutes, then we go."],
            .happy: ["Done. Nap time. zzz", "Good. Back to bed."],
            .sleepy: ["zzz… rest day… zzz"],
            .sad: ["I slept through yesterday too."],
            .shy: ["…already asleep."],
        ],
    ]

    public static func line(_ personality: Personality, _ mood: Mood, seed: Int = 0) -> String {
        let options = lines[personality]?[mood] ?? ["…"]
        return options[abs(seed) % options.count]
    }

    /// A reminder in the Tako's voice, matching the web push wording.
    public static func reminder(_ personality: Personality, habit: String) -> String {
        switch personality {
        case .cheerful: "\(habit) is waiting for you!"
        case .calm: "Whenever you're ready: \(habit)."
        case .cheeky: "Psst. \(habit). Your streak is watching."
        case .sleepy: "*yawn* …\(habit), before bed?"
        }
    }
}
