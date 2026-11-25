import Darwin
import Foundation

/// A check-in made while the server couldn't be reached.
public struct PendingCheckIn: Codable, Sendable, Hashable, Identifiable {
    public enum Action: Codable, Sendable, Hashable {
        /// Set the day's progress (see `APIClient.checkIn`).
        case set(APIClient.Progress)
        /// Remove the day's check-in.
        case clear
    }

    public var id: UUID
    public var habitId: Int
    public var day: String
    public var action: Action
    public var createdAt: Date

    public init(habitId: Int, day: String, action: Action, id: UUID = UUID(), createdAt: Date = Date()) {
        self.id = id
        self.habitId = habitId
        self.day = day
        self.action = action
        self.createdAt = createdAt
    }
}

/// Check-ins waiting to reach the server, kept on disk so they survive a
/// restart and are shared with the widget. Later changes to the same habit and
/// day replace earlier ones; they are sent in order when the network is back.
public actor OfflineQueue {
    private let file: URL

    public init(file: URL = TakoConfig.sharedDirectory.appendingPathComponent("pending-checkins.json")) {
        self.file = file
    }

    // Writes replace the whole file atomically. Read it each time so edits from
    // the widget process are visible even when the app has been suspended.
    public var pending: [PendingCheckIn] {
        (try? JSONDecoder().decode([PendingCheckIn].self, from: Data(contentsOf: file))) ?? []
    }

    @discardableResult
    public func enqueue(
        _ item: PendingCheckIn,
        goal: Int? = nil,
        whileCurrent isCurrent: @Sendable () -> Bool = { true }
    ) -> Bool {
        edit(whileCurrent: isCurrent) { items in
            var merged = item
            if case var .set(progress) = item.action {
                if progress.count == nil, progress.note == nil {
                    progress.count = goal
                }
                if let earlier = items.last(where: { $0.habitId == item.habitId && $0.day == item.day }) {
                    let previous: APIClient.Progress = switch earlier.action {
                    case let .set(progress): progress
                    case .clear: .init(count: 0, note: "")
                    }
                    if progress.note != nil {
                        progress.count = progress.count ?? previous.count
                    }
                    if progress.count != nil {
                        progress.note = progress.note ?? previous.note
                    }
                }
                merged.action = .set(progress)
            }
            items.removeAll { $0.habitId == item.habitId && $0.day == item.day }
            items.append(merged)
        }
    }

    /// Sends everything it can. Stops at the first network failure; drops
    /// items the server refuses (the day left the fix window, the habit is gone).
    /// Returns the habits as the server now sees them.
    @discardableResult
    public func flush(
        using client: APIClient,
        whileCurrent isCurrent: @Sendable () -> Bool = { true }
    ) async -> [Habit] {
        guard !pending.isEmpty,
              let lock = QueueFileLock(file: file.appendingPathExtension("send.lock"), nonblocking: true)
        else { return [] }
        defer { lock.unlock() }

        var updated: [Habit] = []
        while !Task.isCancelled, isCurrent(), let item = pending.first {
            do {
                let habit: Habit = switch item.action {
                case let .set(progress): try await client.checkIn(item.habitId, day: item.day, progress)
                case .clear: try await client.clearCheckIn(item.habitId, day: item.day)
                }
                updated.removeAll { $0.id == habit.id }
                updated.append(habit)
            } catch APIError.offline {
                break
            } catch APIError.signedOut {
                break
            } catch APIError.server(_, let status) where status == 429 || status >= 500 {
                break
            } catch {
                if Task.isCancelled || !isCurrent() { break }
            }
            // The app can enqueue a newer edit while a request is in flight.
            // Remove the request that completed and leave any replacement intact.
            guard edit({ $0.removeAll { $0.id == item.id } }) else { break }
        }
        return updated
    }

    @discardableResult
    public func clear() -> Bool {
        edit { $0 = [] }
    }

    private func edit(
        whileCurrent isCurrent: () -> Bool = { true },
        _ change: (inout [PendingCheckIn]) -> Void
    ) -> Bool {
        guard let lock = QueueFileLock(file: file.appendingPathExtension("edit.lock")) else { return false }
        defer { lock.unlock() }
        guard isCurrent() else { return false }
        var items = pending
        change(&items)
        do {
            try JSONEncoder().encode(items).write(to: file, options: .atomic)
            return true
        } catch {
            return false
        }
    }
}

/// Independent queue instances (including in the app and widget processes)
/// must coordinate read-modify-write operations on their shared file.
private struct QueueFileLock {
    let descriptor: Int32

    init?(file: URL, nonblocking: Bool = false) {
        do {
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        } catch { return nil }
        let descriptor = Darwin.open(file.path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
        guard descriptor >= 0 else { return nil }
        let flags = nonblocking ? LOCK_EX | LOCK_NB : LOCK_EX
        guard flock(descriptor, flags) == 0 else {
            Darwin.close(descriptor)
            return nil
        }
        self.descriptor = descriptor
    }

    func unlock() { Darwin.close(descriptor) }
}

extension Habit {
    /// The habit as it will look once a pending check-in reaches the server.
    /// Streaks are estimated; the server's answer replaces this on sync.
    public func applying(_ item: PendingCheckIn) -> Habit {
        guard item.habitId == id else { return self }
        var habit = self
        let dayIndex = habit.days.firstIndex { $0.day == item.day }
        let wasDone = item.day == today.day ? today.done : dayIndex.map { days[$0].status == .done } ?? false
        let count: Int
        var note: String?
        switch item.action {
        case .clear:
            count = 0
            note = ""
        case let .set(progress):
            if progress.count == nil, let note = progress.note {
                if item.day == today.day { habit.today.note = note }
                return habit
            }
            count = progress.count ?? goal
            note = progress.note
        }
        let isDone = count >= goal
        if let index = dayIndex {
            habit.days[index].count = count
            if isDone {
                habit.days[index].status = .done
            } else if count > 0 {
                habit.days[index].status = .partial
            } else {
                habit.days[index].status = item.day == today.day ? (today.scheduled ? .pending : .off) : .missed
            }
        }
        if item.day == today.day {
            habit.today.count = count
            habit.today.done = isDone
            if let note { habit.today.note = note }
        }
        if isDone != wasDone {
            habit.total = max(0, habit.total + (isDone ? 1 : -1))
            if streakUnit == .day {
                habit.streak = max(0, habit.streak + (isDone ? 1 : -1))
                habit.best = max(habit.best, habit.streak)
            } else if item.day >= Days.shift(today.day, by: -((Days.weekday(today.day) + 6) % 7)), var week = habit.week {
                week.done = max(0, week.done + (isDone ? 1 : -1))
                habit.week = week
            }
        }
        return habit
    }
}
