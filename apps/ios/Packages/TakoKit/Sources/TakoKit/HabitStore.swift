import Foundation
import Observation

/// Feedback the interface turns into sound and haptics.
public enum Feedback: Sendable, Hashable {
    /// A small step, like one more glass.
    case tick
    /// A check-in undone.
    case toggle
    /// A habit done for today.
    case done
    /// Everything due today is done, or a celebration.
    case success
    case error
}

/// The signed-in user's habits, shared by every screen. Check-ins update the
/// list at once; offline ones wait in the queue and sync later.
@MainActor
@Observable
public final class HabitStore {
    public private(set) var habits: [Habit] = []
    public private(set) var today: String = Days.today()
    public private(set) var isLoading = false
    public private(set) var hasLoaded = false
    /// The latest problem, for a banner or toast.
    public var message: String?
    /// A level-up or badge to show, cleared by the interface when dismissed.
    public var celebration: Celebration?
    /// True after the server ended the session.
    public private(set) var signedOut = false
    public private(set) var pendingCount = 0

    /// Called after every change, to refresh widgets and reminders.
    @ObservationIgnored public var onChange: (([Habit]) -> Void)?
    /// Called for sounds and haptics.
    @ObservationIgnored public var onFeedback: ((Feedback) -> Void)?

    @ObservationIgnored public let client: APIClient
    @ObservationIgnored private let injectedQueue: OfflineQueue?
    @ObservationIgnored private var cache: AccountCache?
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var timeZoneID: String?
    @ObservationIgnored private let ledger: CelebrationLedger

    public init(client: APIClient, queue: OfflineQueue? = nil, ledger: CelebrationLedger = CelebrationLedger()) {
        self.client = client
        self.injectedQueue = queue
        self.ledger = ledger
        if let token = client.tokens.token() {
            useCache(for: token)
        }
    }

    public func habit(_ id: Int) -> Habit? { habits.first { $0.id == id } }

    public var accountTimeZone: TimeZone { timeZoneID.flatMap(TimeZone.init(identifier:)) ?? .current }

    /// Keeps the cache and the widget on the server account's calendar day.
    public func setTimeZone(_ zone: TimeZone) {
        if let token = client.tokens.token() { useCache(for: token) }
        guard timeZoneID != zone.identifier else { return }
        timeZoneID = zone.identifier
        advanceDayIfNeeded()
        saveSnapshot()
    }

    /// Sends anything queued, then loads the list.
    public func refresh() async {
        guard let operation = beginOperation() else { return }
        guard !isLoading else { return }
        isLoading = true
        defer { if operation.generation == generation { isLoading = false } }
        let flushed = await operation.queue.flush(using: operation.client) { [client] in
            client.tokens.token() == operation.token
        }
        guard isCurrent(operation) else { return }
        guard operation.client.isSignedIn else {
            handle(APIError.signedOut, for: operation)
            return
        }
        do {
            let page = try await operation.client.habits()
            let pending = await operation.queue.pending
            guard isCurrent(operation) else { return }
            today = page.today
            habits = page.habits.map { habit in pending.reduce(habit) { $0.applying($1) } }
            pendingCount = pending.count
            hasLoaded = true
            message = nil
            changed()
        } catch {
            guard isCurrent(operation) else { return }
            let pending = await operation.queue.pending
            guard isCurrent(operation) else { return }
            pendingCount = pending.count
            for habit in flushed { put(habit) }
            if !flushed.isEmpty { changed() }
            handle(error, for: operation)
        }
    }

    // MARK: Check-ins

    private func isDone(_ habit: Habit, _ day: String) -> Bool {
        day == habit.today.day ? habit.today.done : habit.days.first { $0.day == day }?.status == .done
    }

    /// Marks a day done, or clears it (keeping any note) when it already is.
    public func toggle(_ habit: Habit, day: String? = nil) async {
        advanceDayIfNeeded()
        let current = self.habit(habit.id) ?? habit
        let day = day ?? current.today.day
        let progress = isDone(current, day) ? APIClient.Progress(count: 0) : APIClient.Progress()
        await checkIn(habit, day: day, progress)
    }

    /// Sets today's count toward a numeric goal.
    public func setCount(_ habit: Habit, _ count: Int) async {
        advanceDayIfNeeded()
        let day = self.habit(habit.id)?.today.day ?? habit.today.day
        await checkIn(habit, day: day, APIClient.Progress(count: min(10_000, max(0, count))))
    }

    /// Saves today's note without changing progress.
    public func saveNote(_ habit: Habit, _ note: String) async {
        advanceDayIfNeeded()
        let day = self.habit(habit.id)?.today.day ?? habit.today.day
        await checkIn(habit, day: day, APIClient.Progress(note: String(note.prefix(280))))
    }

    @discardableResult
    public func checkIn(_ habit: Habit, day: String, _ progress: APIClient.Progress) async -> Bool {
        guard let operation = beginOperation(), self.habit(habit.id) != nil else { return false }
        let item = PendingCheckIn(habitId: habit.id, day: day, action: .set(progress))
        let flushed = await operation.queue.flush(using: operation.client) { [client] in
            client.tokens.token() == operation.token
        }
        let pending = await operation.queue.pending
        guard isCurrent(operation) else { return false }
        for habit in flushed { put(habit) }
        pendingCount = pending.count
        guard let before = self.habit(habit.id) else { return false }
        guard operation.client.isSignedIn else {
            handle(APIError.signedOut, for: operation)
            return false
        }
        if pending.contains(where: { $0.habitId == item.habitId && $0.day == item.day }) {
            return await enqueue(item, for: before, operation: operation)
        }
        do {
            let after = try await operation.client.checkIn(habit.id, day: day, progress)
            guard isCurrent(operation) else { return false }
            settle(before: before, after: after)
            return true
        } catch APIError.offline {
            return await enqueue(item, for: before, operation: operation)
        } catch {
            handle(error, for: operation)
            return false
        }
    }

    private func enqueue(_ item: PendingCheckIn, for before: Habit, operation: Operation) async -> Bool {
        guard isCurrent(operation) else { return false }
        let saved = await operation.queue.enqueue(item, goal: before.goal) { [client] in
            client.tokens.token() == operation.token
        }
        guard saved else {
            handle(APIError.unexpected("Couldn't save the offline check-in"), for: operation)
            return false
        }
        let pending = await operation.queue.pending
        guard isCurrent(operation) else { return false }
        pendingCount = pending.count
        let optimistic = (habit(item.habitId) ?? before).applying(item)
        settle(before: before, after: optimistic, offline: true)
        return true
    }

    private func settle(before: Habit, after: Habit, offline: Bool = false) {
        put(after)
        if !offline, let party = ledger.celebration(before: before, after: after) {
            celebration = party
            onFeedback?(.success)
        } else if after.today.done, !before.today.done {
            let all = habits.allSatisfy { $0.today.done || !$0.today.scheduled }
            onFeedback?(all ? .success : .done)
        } else {
            onFeedback?(after.today.count > before.today.count ? .tick : .toggle)
        }
        changed()
    }

    // MARK: Editing

    @discardableResult
    public func create(_ input: HabitInput) async -> Habit? {
        guard let operation = beginOperation() else { return nil }
        do {
            let habit = try await operation.client.createHabit(input)
            guard isCurrent(operation) else { return nil }
            put(habit)
            onFeedback?(.success)
            changed()
            return habit
        } catch {
            handle(error, for: operation)
            return nil
        }
    }

    @discardableResult
    public func update(_ id: Int, _ input: HabitInput) async -> Habit? {
        guard let operation = beginOperation() else { return nil }
        do {
            let habit = try await operation.client.updateHabit(id, input)
            guard isCurrent(operation) else { return nil }
            put(habit)
            changed()
            return habit
        } catch {
            handle(error, for: operation)
            return nil
        }
    }

    public func archive(_ habit: Habit, _ archived: Bool = true) async -> Bool {
        var input = HabitInput()
        input.archived = archived
        return await update(habit.id, input) != nil
    }

    public func delete(_ habit: Habit) async -> Bool {
        guard let operation = beginOperation() else { return false }
        do {
            try await operation.client.deleteHabit(habit.id)
            guard isCurrent(operation) else { return false }
            habits.removeAll { $0.id == habit.id }
            changed()
            return true
        } catch {
            handle(error, for: operation)
            return false
        }
    }

    /// Moves habits into a new order, like `List.onMove`.
    public func move(from source: IndexSet, to destination: Int) async {
        guard let operation = beginOperation(), source.allSatisfy(habits.indices.contains) else { return }
        let previous = habits
        var reordered = habits
        let moving = source.sorted().map { reordered[$0] }
        for index in source.sorted(by: >) { reordered.remove(at: index) }
        let target = destination - source.filter { $0 < destination }.count
        reordered.insert(contentsOf: moving, at: min(max(0, target), reordered.count))
        habits = reordered
        do {
            try await operation.client.reorderHabits(reordered.map(\.id))
            guard isCurrent(operation) else { return }
            changed()
        } catch {
            guard isCurrent(operation) else { return }
            habits = previous
            handle(error, for: operation)
        }
    }

    /// Replaces or adds a habit in the list; archived habits leave it.
    public func put(_ habit: Habit) {
        if habit.archived {
            habits.removeAll { $0.id == habit.id }
        } else if let index = habits.firstIndex(where: { $0.id == habit.id }) {
            habits[index] = habit
        } else {
            habits.append(habit)
        }
    }

    /// Forgets everything, for signing out.
    public func reset() async {
        let currentCache = cache
        let queue = injectedQueue ?? currentCache.map { OfflineQueue(file: $0.queueFile) }
        if injectedQueue == nil, let currentCache {
            try? FileManager.default.removeItem(at: currentCache.snapshotFile)
        }
        clearState()
        cache = nil
        onChange?([])
        await queue?.clear()
    }

    // MARK: Plumbing

    private struct Operation: Sendable {
        let token: String
        let generation: Int
        let client: APIClient
        let queue: OfflineQueue
    }

    private func beginOperation() -> Operation? {
        guard let token = client.tokens.token() else { return nil }
        useCache(for: token)
        advanceDayIfNeeded()
        guard let cache else { return nil }
        let sessionClient = client.usingSessionToken(token)
        let queue = injectedQueue ?? OfflineQueue(file: cache.queueFile)
        return Operation(token: token, generation: generation, client: sessionClient, queue: queue)
    }

    private func isCurrent(_ operation: Operation) -> Bool {
        generation == operation.generation && client.tokens.token() == operation.token
    }

    private func useCache(for token: String) {
        let accountCache = AccountCache(baseURL: client.baseURL, token: token)
        guard accountCache != cache else { return }
        clearState()
        cache = accountCache
        if injectedQueue == nil, let snapshot = Snapshot.load(from: accountCache.snapshotFile) {
            timeZoneID = snapshot.timeZoneID
            let active = snapshot.advanced(to: Days.today(in: accountTimeZone))
            habits = active.habits
            today = active.today
        }
    }

    private func advanceDayIfNeeded() {
        let day = Days.today(in: accountTimeZone)
        guard day > today else { return }
        let advanced = Snapshot(today: today, habits: habits, timeZoneID: timeZoneID).advanced(to: day)
        today = advanced.today
        habits = advanced.habits
        onChange?(habits)
    }

    private func clearState() {
        generation += 1
        habits = []
        today = Days.today()
        timeZoneID = nil
        isLoading = false
        hasLoaded = false
        message = nil
        celebration = nil
        signedOut = false
        pendingCount = 0
    }

    private func saveSnapshot() {
        guard injectedQueue == nil, let cache, client.isSignedIn else { return }
        Snapshot(today: today, habits: habits, timeZoneID: timeZoneID).save(to: cache.snapshotFile)
    }

    private func changed() {
        saveSnapshot()
        onChange?(habits)
    }

    private func handle(_ error: Error, for operation: Operation) {
        guard isCurrent(operation) else { return }
        if case APIError.signedOut = error {
            signedOut = true
            client.endSession(ifCurrent: operation.token)
        }
        message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        onFeedback?(.error)
    }
}
