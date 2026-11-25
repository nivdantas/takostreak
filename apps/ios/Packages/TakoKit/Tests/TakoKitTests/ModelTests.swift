import Foundation
import Testing
@testable import TakoKit

@Suite("The app reads what the backend sends")
struct ModelTests {
    @Test func habitsListDecodes() throws {
        let page = try Fixture.decode(HabitsPage.self, "habits")
        #expect(page.habits.count == 3)
        let water = try #require(page.habits.first { $0.name == "Drink water" })
        #expect(water.goal == 8)
        #expect(water.unit == "glasses")
        #expect(water.reminderTime == "08:30")
        #expect(water.pet.look == PetLook(name: "Splash", color: "sky", pattern: "plain", accessory: "none", personality: .cheeky))
        #expect(water.today.count == 3)
        #expect(water.today.note == "halfway there")
        #expect(water.days.count == 7)
        #expect(water.isCounted)
        let share = try #require(water.share)
        #expect(share.members.map(\.username) == ["Bia"])
    }

    @Test func weeklyHabitReportsWeeks() throws {
        let gym = try #require(try Fixture.habits().first { $0.name == "Gym" })
        #expect(gym.streakUnit == .week)
        #expect(gym.week?.target == 3)
        #expect(gym.schedule.kind == .weekly)
        #expect(gym.pet.level == 2)
        #expect(gym.scheduleDescription == "3× a week")
    }

    @Test func detailDecodesStatsAndNotes() throws {
        let detail = try Fixture.decode(HabitDetail.self, "habit-detail")
        #expect(detail.habit.name == "Gym")
        #expect(detail.habit.days.count == 371)
        #expect(detail.stats.weeks.count == 12)
        #expect(detail.notes.isEmpty)
    }

    @Test func accountAndFriendsDecode() throws {
        let user = try Fixture.decode(User.self, "user")
        #expect(user.timezone == "America/Manaus")
        #expect(user.hasPassword)
        let friends = try Fixture.decode(FriendsPage.self, "friends")
        #expect(friends.friends.map(\.username) == ["Ana"])
        #expect(friends.requests.first?.habit.name == "Drink water")
        let invite = try Fixture.decode(Invite.self, "invite")
        #expect(APIClient.inviteToken(from: invite.url) == invite.token)
        let preview = try Fixture.decode(InvitePreview.self, "invite-preview")
        #expect(preview.from.username == "Ana")
        #expect(!preview.isOwn)
    }

    @Test func unknownValuesFromANewerServerFallBack() throws {
        let json = #"{"day":"2026-11-24","status":"vacation","count":0}"#
        #expect(try JSONDecoder().decode(DayState.self, from: Data(json.utf8)).status == .off)
    }

    @Test func habitInputSendsOnlyWhatChanged() throws {
        var input = HabitInput()
        input.name = "Read"
        input.reminderTime = .some(nil)
        let object = try #require(try JSONSerialization.jsonObject(with: encoded(input)) as? [String: Any])
        #expect(Set(object.keys) == ["name", "reminderTime"])
        #expect(object["reminderTime"] is NSNull)
    }

    @Test func inviteLinksFromTheWebAndTheAppScheme() {
        #expect(APIClient.inviteToken(from: URL(string: "https://tako.app/invite/abc123")!) == "abc123")
        #expect(APIClient.inviteToken(from: URL(string: "takostreak://invite/xyz")!) == "xyz")
        #expect(APIClient.inviteToken(from: URL(string: "https://tako.app/app")!) == nil)
    }
}

@Suite("Days and Tako's catalogue")
struct CatalogTests {
    @Test func daysAreCalendarDays() {
        #expect(Days.shift("2026-12-31", by: 1) == "2027-01-01")
        #expect(Days.shift("2026-03-01", by: -1) == "2026-02-28")
        #expect(Days.weekday("2026-11-24") == 2)
        #expect(Days.initial("2026-11-22") == "S")
        let late = Date(timeIntervalSince1970: 1_795_487_400) // 2026-11-24 02:30 UTC
        #expect(Days.day(of: late, in: TimeZone(identifier: "UTC")!) == "2026-11-24")
        #expect(Days.day(of: late, in: TimeZone(identifier: "America/Manaus")!) == "2026-11-23")
    }

    @Test func catalogueMatchesTheServer() {
        #expect(Catalog.levels == [0, 3, 7, 14, 30, 60, 100, 180, 365])
        #expect(Catalog.accessories.first { $0.id == "crown" }?.level == 9)
        #expect(Catalog.color("unknown").id == "peach")
        #expect(Catalog.unlocks(at: 5).map(\.id).sorted() == ["glasses", "stripes"])
    }

    @Test func moodsFollowToday() throws {
        var habit = try #require(try Fixture.habits().first)
        habit.today.done = true
        #expect(habit.mood == .happy)
        habit.today.done = false
        habit.today.scheduled = false
        #expect(habit.mood == .sleepy)
        #expect(!habit.line.isEmpty)
        #expect(unitLabel(.week, 1) == "1 week")
        #expect(unitLabel(.day, 3) == "3 days")
    }
}
