import Foundation

/// A moment worth a party: a Tako levelled up, or a streak hit a badge.
public struct Celebration: Sendable, Hashable, Identifiable {
    public enum Kind: String, Sendable, Hashable { case level, milestone }

    public let habit: Habit
    public let kind: Kind
    public let value: Int
    public var id: String { "\(habit.id):\(kind.rawValue):\(value)" }

    public var title: String {
        switch kind {
        case .level: "\(habit.pet.name) reached level \(value)."
        case .milestone: "\(value) \(habit.streakUnit == .week ? "weeks" : "days") in a row."
        }
    }

    public var subtitle: String {
        switch kind {
        case .level:
            let new = Catalog.unlocks(at: value).map(\.label)
            return Catalog.label(habit.pet.stage) + (new.isEmpty ? "" : " · New: " + new.joined(separator: ", "))
        case .milestone:
            return "A new badge for \(habit.pet.name)'s collection."
        }
    }
}

/// Remembers which moments were celebrated, so undoing and redoing a check-in
/// never throws the same party twice.
public final class CelebrationLedger: @unchecked Sendable {
    private let defaults: UserDefaults
    private let key = "tako-celebrated"
    private let lock = NSLock()

    public init(defaults: UserDefaults = UserDefaults(suiteName: TakoConfig.appGroup) ?? .standard) {
        self.defaults = defaults
    }

    func firstTime(_ id: String) -> Bool {
        lock.withLock {
            var seen = defaults.stringArray(forKey: key) ?? []
            if seen.contains(id) { return false }
            seen.append(id)
            defaults.set(Array(seen.suffix(500)), forKey: key)
            return true
        }
    }

    /// What changed between two versions of a habit that deserves a party.
    public func celebration(before: Habit, after: Habit) -> Celebration? {
        if after.pet.level > before.pet.level, firstTime("\(after.id):level:\(after.pet.level)") {
            return Celebration(habit: after, kind: .level, value: after.pet.level)
        }
        let reached = { (habit: Habit) in habit.milestones.filter(\.reached).count }
        if reached(after) > reached(before), let milestone = after.milestones.last(where: \.reached),
           firstTime("\(after.id):streak:\(milestone.threshold)") {
            return Celebration(habit: after, kind: .milestone, value: milestone.threshold)
        }
        return nil
    }
}
