import Foundation
import Testing
@testable import TakoKit

@MainActor
@Suite("The habit store")
struct StoreTests {
    func makeStore(_ transport: ScriptedTransport) -> HabitStore {
        let defaults = UserDefaults(suiteName: "takokit-tests-\(UUID().uuidString)")!
        return HabitStore(client: client(transport), queue: OfflineQueue(file: temporaryFile()), ledger: CelebrationLedger(defaults: defaults))
    }

    @Test func refreshLoadsTheList() async throws {
        let transport = ScriptedTransport()
        transport.on("GET", "/api/habits", json: try Fixture.data("habits"))
        let store = makeStore(transport)
        await store.refresh()
        #expect(store.habits.count == 3)
        #expect(store.hasLoaded)
        #expect(transport.requests.first?.value(forHTTPHeaderField: "Authorization") == "Bearer token")
    }

    @Test func aLevelUpIsCelebratedOnce() async throws {
        let transport = ScriptedTransport()
        let habits = try Fixture.habits()
        var before = try #require(habits.first { $0.name == "Read" })
        before.pet.level = 1
        var after = before
        after.pet.level = 2
        after.today.done = true
        let store = makeStore(transport)
        store.put(before)
        var feedback: [Feedback] = []
        store.onFeedback = { feedback.append($0) }
        let path = "/api/habits/\(before.id)/checkins/\(before.today.day)"
        transport.on("PUT", path, json: encoded(after))
        await store.toggle(before)
        #expect(store.celebration?.kind == .level)
        #expect(feedback == [.success])
        store.celebration = nil
        transport.on("PUT", path, json: encoded(after))
        await store.toggle(before)
        #expect(store.celebration == nil)
    }

    @Test func offlineCheckInsShowAtOnceAndQueue() async throws {
        let transport = ScriptedTransport()
        let read = try #require(try Fixture.habits().first { $0.name == "Read" })
        let store = makeStore(transport)
        store.put(read)
        transport.offline("PUT", "/api/habits/\(read.id)/checkins/\(read.today.day)")
        await store.toggle(read)
        #expect(store.habit(read.id)?.today.done == true)
        #expect(store.pendingCount == 1)
        #expect(store.message == nil)
    }

    @Test func doneHabitsAreClearedWithCountZero() async throws {
        let transport = ScriptedTransport()
        var gym = try #require(try Fixture.habits().first { $0.name == "Gym" })
        gym.today.done = true
        let store = makeStore(transport)
        store.put(gym)
        transport.on("PUT", "/api/habits/\(gym.id)/checkins/\(gym.today.day)", json: encoded(gym))
        await store.toggle(gym)
        #expect(try transport.body(0, as: APIClient.Progress.self) == APIClient.Progress(count: 0))
    }

    @Test func anEndedSessionSignsOut() async throws {
        let transport = ScriptedTransport()
        transport.on("GET", "/api/habits", status: 401, json: Data(#"{"error":"Unauthorized"}"#.utf8))
        let store = makeStore(transport)
        await store.refresh()
        #expect(store.signedOut)
        #expect(!store.client.isSignedIn)
    }

    @Test func serverMessagesReachThePerson() async throws {
        let transport = ScriptedTransport()
        transport.on("POST", "/api/habits", status: 400, json: try Fixture.data("error"))
        let store = makeStore(transport)
        var input = HabitInput()
        input.name = "x"
        #expect(await store.create(input) == nil)
        #expect(store.message == "That accessory unlocks at level 9.")
    }

    @Test func movingReordersAndSaves() async throws {
        let transport = ScriptedTransport()
        let habits = try Fixture.habits()
        let store = makeStore(transport)
        habits.forEach(store.put)
        transport.on("PUT", "/api/habits/order")
        await store.move(from: [2], to: 0)
        #expect(store.habits.map(\.id) == [habits[2].id, habits[0].id, habits[1].id])
        struct Order: Decodable { var ids: [Int] }
        #expect(try transport.body(0, as: Order.self).ids == store.habits.map(\.id))
    }
}
