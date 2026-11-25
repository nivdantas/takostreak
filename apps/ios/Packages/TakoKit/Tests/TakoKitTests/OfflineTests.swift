import Foundation
import Testing
@testable import TakoKit

@Suite("Offline check-ins")
struct OfflineTests {
    @Test func applyingACheckInEstimatesTheResult() throws {
        let read = try #require(try Fixture.habits().first { $0.name == "Read" })
        let done = read.applying(PendingCheckIn(habitId: read.id, day: read.today.day, action: .set(.init())))
        #expect(done.today.done)
        #expect(done.today.count == 1)
        #expect(done.total == read.total + 1)
        #expect(done.days.last?.status == .done)
        let undone = done.applying(PendingCheckIn(habitId: read.id, day: read.today.day, action: .set(.init(count: 0))))
        #expect(!undone.today.done)
        #expect(undone.total == read.total)
    }

    @Test func aNoteAloneKeepsProgress() throws {
        let water = try #require(try Fixture.habits().first { $0.name == "Drink water" })
        let noted = water.applying(PendingCheckIn(habitId: water.id, day: water.today.day, action: .set(.init(note: "later"))))
        #expect(noted.today.count == 3)
        #expect(noted.today.note == "later")
        #expect(!noted.today.done)
    }

    @Test func laterChangesReplaceEarlierOnesAndKeepNotes() async throws {
        let queue = OfflineQueue(file: temporaryFile())
        await queue.enqueue(PendingCheckIn(habitId: 1, day: "2026-11-24", action: .set(.init(note: "tired"))))
        await queue.enqueue(PendingCheckIn(habitId: 1, day: "2026-11-24", action: .set(.init(count: 4))))
        await queue.enqueue(PendingCheckIn(habitId: 2, day: "2026-11-24", action: .clear))
        let pending = await queue.pending
        #expect(pending.count == 2)
        #expect(pending.first?.action == .set(.init(count: 4, note: "tired")))
    }

    @Test func theQueueSurvivesARestart() async throws {
        let file = temporaryFile()
        await OfflineQueue(file: file).enqueue(PendingCheckIn(habitId: 7, day: "2026-11-24", action: .clear))
        #expect(await OfflineQueue(file: file).pending.map(\.habitId) == [7])
    }

    @Test func updatesFromSeparateQueueInstancesMergeByDay() async throws {
        let file = temporaryFile()
        let app = OfflineQueue(file: file)
        let widget = OfflineQueue(file: file)
        let day = "2026-11-24"

        #expect(await app.enqueue(PendingCheckIn(habitId: 1, day: day, action: .set(.init())), goal: 8))
        #expect(await widget.enqueue(PendingCheckIn(habitId: 1, day: day, action: .set(.init(note: "At lunch")))))

        let pending = await app.pending
        #expect(pending.count == 1)
        #expect(pending.first?.action == .set(.init(count: 8, note: "At lunch")))
    }

    @Test func offlineNotesKeepCompletionUnderAnEarlierGoal() throws {
        var water = try #require(try Fixture.habits().first { $0.name == "Drink water" })
        water.today.done = true
        water.days[water.days.count - 1].status = .done
        #expect(water.today.count < water.goal)
        let noted = water.applying(PendingCheckIn(habitId: water.id, day: water.today.day, action: .set(.init(note: "Done"))))
        #expect(noted.today.done)
        #expect(noted.today.note == "Done")
        #expect(noted.days.last?.status == .done)
        #expect(noted.streak == water.streak)
    }

    @Test func theCacheIsScopedByAccountAndBackendAndSurvivesTokenRotation() async throws {
        func token(userID: Int, version: Int) -> String {
            let payload = Data("{\"id\":\(userID),\"v\":\(version)}".utf8).base64EncodedString().replacingOccurrences(of: "=", with: "")
            return "header.\(payload).signature"
        }
        let root = temporaryFile()
        let baseURL = URL(string: "https://tako.test")!
        let primary = AccountCache(baseURL: baseURL, token: token(userID: 42, version: 1), directory: root)
        let secondary = AccountCache(baseURL: baseURL, token: token(userID: 18, version: 1), directory: root)
        let rotated = AccountCache(baseURL: URL(string: "https://TAKO.test:443/")!, token: token(userID: 42, version: 2), directory: root)
        let otherBackend = AccountCache(baseURL: URL(string: "http://tako.test")!, token: token(userID: 42, version: 1), directory: root)

        Snapshot(today: "2026-11-24", habits: try Fixture.habits()).save(to: primary.snapshotFile)
        #expect(Snapshot.load(from: secondary.snapshotFile) == nil)
        #expect(Snapshot.load(from: otherBackend.snapshotFile) == nil)
        #expect(Snapshot.load(from: rotated.snapshotFile)?.habits.count == 3)

        await OfflineQueue(file: primary.queueFile).enqueue(PendingCheckIn(habitId: 1, day: "2026-11-24", action: .clear))
        #expect(await OfflineQueue(file: secondary.queueFile).pending.isEmpty)
        #expect(await OfflineQueue(file: rotated.queueFile).pending.count == 1)
    }

    @Test func aCachedDayRollsOverWithoutReusingItsCountsOrNotes() throws {
        var habits = try Fixture.habits()
        let gymIndex = try #require(habits.firstIndex { $0.name == "Gym" })
        let weeklyTarget = habits[gymIndex].schedule.target
        habits[gymIndex].week?.done = weeklyTarget
        let snapshot = Snapshot(today: "2026-11-24", habits: habits)

        let tomorrow = snapshot.advanced(to: "2026-11-25")
        let water = try #require(tomorrow.habits.first { $0.name == "Drink water" })
        #expect(water.today.day == "2026-11-25")
        #expect(water.today.scheduled)
        #expect(water.today.count == 0)
        #expect(water.today.note.isEmpty)
        #expect(water.days.last(where: { $0.day == snapshot.today })?.count == 3)
        #expect(!tomorrow.habits[gymIndex].today.scheduled)

        let saturday = tomorrow.advanced(to: "2026-11-28")
        #expect(saturday.habits.first(where: { $0.name == "Read" })?.today.scheduled == false)
        let monday = saturday.advanced(to: "2026-11-30")
        #expect(monday.habits[gymIndex].week?.done == 0)
        #expect(monday.habits[gymIndex].today.scheduled)
    }

    @Test func flushSendsInOrderStopsWhenOfflineAndDropsRefusals() async throws {
        let habits = try Fixture.habits()
        let transport = ScriptedTransport()
        let queue = OfflineQueue(file: temporaryFile())
        await queue.enqueue(PendingCheckIn(habitId: habits[0].id, day: "2026-11-24", action: .set(.init())))
        await queue.enqueue(PendingCheckIn(habitId: habits[1].id, day: "2026-11-20", action: .set(.init())))
        await queue.enqueue(PendingCheckIn(habitId: habits[2].id, day: "2026-11-24", action: .clear))
        transport.on("PUT", "/api/habits/\(habits[0].id)/checkins/2026-11-24", json: encoded(habits[0]))
        transport.on("PUT", "/api/habits/\(habits[1].id)/checkins/2026-11-20", status: 400, json: Data(#"{"error":"too old"}"#.utf8))
        transport.offline("DELETE", "/api/habits/\(habits[2].id)/checkins/2026-11-24")
        let updated = await queue.flush(using: client(transport))
        #expect(updated.map(\.id) == [habits[0].id])
        #expect(await queue.pending.map(\.habitId) == [habits[2].id])
    }
}
