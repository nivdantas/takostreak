import AppIntents
import Foundation
import TakoKit
import WidgetKit

struct CheckInHabitEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Habit"
    static let defaultQuery = CheckInHabitQuery()

    let accountID: String
    let habitID: Int
    let name: String
    let petName: String

    init(_ habit: Habit, accountID: String) {
        self.accountID = accountID
        habitID = habit.id
        name = habit.name
        petName = habit.pet.name
    }

    var id: String { "\(accountID)/\(habitID)" }
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: "\(petName)")
    }
}

struct CheckInHabitQuery: EntityStringQuery {
    func entities(for identifiers: [CheckInHabitEntity.ID]) async throws -> [CheckInHabitEntity] {
        let habits = Dictionary(uniqueKeysWithValues: availableHabits().map { ($0.id, $0) })
        return identifiers.compactMap { habits[$0] }
    }

    func entities(matching string: String) async throws -> [CheckInHabitEntity] {
        let term = string.trimmingCharacters(in: .whitespacesAndNewlines)
        let habits = availableHabits()
        guard !term.isEmpty else { return habits }
        let exact = habits.filter { $0.name.compare(term, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame }
        if !exact.isEmpty { return exact }
        return habits.filter { $0.name.localizedStandardContains(term) || $0.petName.localizedStandardContains(term) }
    }

    func suggestedEntities() async throws -> [CheckInHabitEntity] { availableHabits() }

    private func availableHabits() -> [CheckInHabitEntity] {
        guard let account = CompanionAccount.current(), let snapshot = account.snapshot else { return [] }
        return snapshot.habits.filter { !$0.archived }.map { CheckInHabitEntity($0, accountID: account.cache.identifier) }
    }
}

struct CheckInHabit: AppIntent {
    static let title: LocalizedStringResource = "Check in a habit"
    static let description = IntentDescription("Mark today's goal as complete in TakoStreak.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication

    @Parameter(title: "Habit") var habit: CheckInHabitEntity

    static var parameterSummary: some ParameterSummary { Summary("Check in \(\.$habit)") }

    init() {}

    init(habit: CheckInHabitEntity) { self.habit = habit }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let account = CompanionAccount.current() else { throw CompanionAccount.CheckInError.signIn }
        guard account.cache.identifier == habit.accountID else { throw CompanionAccount.CheckInError.habitMissing }
        defer { WidgetCenter.shared.reloadAllTimelines() }
        let dialog: IntentDialog = switch try await account.checkIn(id: habit.habitID) {
        case .done: "Checked in for \(habit.name)."
        case .alreadyDone: "\(habit.name) is already complete today."
        case .queued: "Saved \(habit.name) on this device. It will sync when you're online."
        }
        return .result(dialog: dialog)
    }
}
