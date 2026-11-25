import Foundation

/// Calendar days as `yyyy-MM-dd`, the way the backend speaks about them.
public enum Days {
    private static let gregorian: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        return calendar
    }()

    /// The calendar day `date` falls on in `timeZone`.
    public static func day(of date: Date, in timeZone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    public static func today(in timeZone: TimeZone = .current) -> String { day(of: Date(), in: timeZone) }

    /// Noon UTC on `day`, a safe anchor for weekday maths and display.
    public static func date(_ day: String) -> Date? {
        let parts = day.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return gregorian.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }

    public static func shift(_ day: String, by offset: Int) -> String {
        guard let date = date(day), let moved = gregorian.date(byAdding: .day, value: offset, to: date) else { return day }
        return Days.day(of: moved, in: gregorian.timeZone)
    }

    /// 0 is Sunday, 6 is Saturday.
    public static func weekday(_ day: String) -> Int {
        guard let date = date(day) else { return 0 }
        return gregorian.component(.weekday, from: date) - 1
    }

    /// "M", "T", … for the day's weekday.
    public static func initial(_ day: String) -> String {
        ["S", "M", "T", "W", "T", "F", "S"][weekday(day)]
    }

    public static let shortWeekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

    /// "Tuesday, November 24" style labels, in the user's locale.
    public static func longLabel(_ day: String, locale: Locale = .current) -> String {
        guard let date = date(day) else { return day }
        let format = Date.FormatStyle(date: .complete, time: .omitted, locale: locale, timeZone: gregorian.timeZone)
        return date.formatted(format.weekday(.wide).month(.wide).day())
    }

    public static func shortLabel(_ day: String, locale: Locale = .current) -> String {
        guard let date = date(day) else { return day }
        return date.formatted(Date.FormatStyle(locale: locale, timeZone: gregorian.timeZone).month(.abbreviated).day())
    }
}
