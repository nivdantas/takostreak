import SwiftUI
import TakoKit
#if os(iOS)
import UIKit
#endif

/// Tako's palette and type, matching the web app (apps/frontend/src/styles.css).
enum Theme {
    // Tako's own scale, unchanged from the original project.
    static let tako100 = Color(hex: "f5d3c4")
    static let tako200 = Color(hex: "f5c0a9")
    static let tako300 = Color(hex: "f6a286")
    static let tako400 = Color(hex: "f98062")
    static let tako500 = Color(hex: "fc562c")
    static let tako600 = Color(hex: "7a1800")
    static let tako700 = Color(hex: "410600")
    static let tako800 = Color(hex: "2d0500")
    static let paper = Color(hex: "f0eeec")
    static let freeze = Color(hex: "9fcbee")

    /// Semantic colours that follow light and dark mode.
    static let background = Color.dynamic(light: "f0eeec", dark: "2d0500")
    static let surface = Color.dynamic(light: "f6f4f4", dark: "380600")
    static let card = Color.dynamic(light: "ffffff", dark: "410600")
    static let text = Color.dynamic(light: "2d0500", dark: "f0eeec")
    static let textSecondary = Color.dynamic(light: "5c4a44", dark: "f5d3c4")
    static let textMuted = Color.dynamic(light: "7a665f", dark: "f5c0a9")
    static let line = Color.dynamic(light: "dfd2cb", dark: "5e1c0d")
    static let tint = Color.dynamic(light: "f5d3c4", dark: "5e1c0d")
    static let accent = Color.dynamic(light: "fc562c", dark: "f98062")
    static let action = Color.dynamic(light: "410600", dark: "f6a286")
    static let actionText = Color.dynamic(light: "ffffff", dark: "2d0500")
    static let danger = Color.dynamic(light: "b42318", dark: "ff8a7a")
    /// Outlines and faces of every Tako, in both modes.
    static let petLine = Color(hex: "2d0500")

    /// A habit Tako's skin colour.
    static func skin(_ color: String) -> Color { Color(hex: Catalog.color(color).hex) }

    // Type: Geist for structure, Instrument Serif italic as the personal voice,
    // Geist Mono for labels. All scale with Dynamic Type.
    static func body(_ size: CGFloat = 17, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom("Geist-Regular", size: size, relativeTo: style)
    }

    static func serif(_ size: CGFloat, relativeTo style: Font.TextStyle = .largeTitle) -> Font {
        .custom("InstrumentSerif-Italic", size: size, relativeTo: style)
    }

    static func mono(_ size: CGFloat = 11, relativeTo style: Font.TextStyle = .caption2) -> Font {
        .custom("GeistMono-Regular", size: size, relativeTo: style)
    }

    static let corner: CGFloat = 22
}

extension Color {
    init(hex: String) {
        let value = UInt64(hex, radix: 16) ?? 0
        self.init(
            .sRGB,
            red: Double((value >> 16) & 0xFF) / 255,
            green: Double((value >> 8) & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255,
            opacity: 1
        )
    }

    static func dynamic(light: String, dark: String) -> Color {
        #if os(iOS)
        Color(UIColor { traits in
            UIColor(Color(hex: traits.userInterfaceStyle == .dark ? dark : light))
        })
        #else
        Color(NSColor(name: nil) { appearance in
            NSColor(Color(hex: appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light))
        })
        #endif
    }
}

/// A small mono uppercase label, like the web app's eyebrows.
struct Eyebrow: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased())
            .font(Theme.mono(11))
            .tracking(0.7)
            .foregroundStyle(Theme.textMuted)
    }
}

/// A heading with a serif italic accent: `Heading("Hello,", accent: "Niv.")`.
struct Heading: View {
    let text: String
    let accent: String?
    var size: CGFloat = 40

    init(_ text: String, accent: String? = nil, size: CGFloat = 40) {
        self.text = text
        self.accent = accent
        self.size = size
    }

    var body: some View {
        (Text(text).font(Theme.body(size, relativeTo: .largeTitle).weight(.semibold))
            + Text(accent.map { " " + $0 } ?? "")
            .font(Theme.serif(size * 1.08))
            .foregroundStyle(Theme.accent))
            .foregroundStyle(Theme.text)
            .tracking(-0.8)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Primary, outline and quiet buttons.
struct TakoButtonStyle: ButtonStyle {
    enum Kind { case primary, outline, danger }
    var kind: Kind = .primary
    var wide = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.body(17, relativeTo: .headline).weight(.medium))
            .padding(.horizontal, 22)
            .frame(minHeight: 50)
            .frame(maxWidth: wide ? .infinity : nil)
            .foregroundStyle(kind == .outline ? Theme.text : kind == .danger ? Color.white : Theme.actionText)
            .background(
                Capsule().fill(kind == .outline ? Color.clear : kind == .danger ? Theme.danger : Theme.action)
            )
            .overlay(Capsule().strokeBorder(kind == .outline ? Theme.line : Color.clear, lineWidth: 1))
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.3, dampingFraction: 0.6), value: configuration.isPressed)
            .contentShape(Capsule())
    }
}

extension ButtonStyle where Self == TakoButtonStyle {
    static var tako: TakoButtonStyle { TakoButtonStyle() }
    static var takoWide: TakoButtonStyle { TakoButtonStyle(wide: true) }
    static var takoOutline: TakoButtonStyle { TakoButtonStyle(kind: .outline) }
    static var takoDanger: TakoButtonStyle { TakoButtonStyle(kind: .danger, wide: true) }
}

/// A rounded card on the page background.
struct Card<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        content
            .padding(16)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous).strokeBorder(Theme.line))
    }
}
