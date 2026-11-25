import SwiftUI
import TakoKit
import WidgetKit

/// A still Tako, drawn at the widget's size so it stays clear in tinted and
/// Lock Screen rendering modes.
struct WidgetTako: View {
    @Environment(\.widgetRenderingMode) private var mode

    var pet: Pet?
    var happy: Bool

    var body: some View {
        Canvas { context, size in
            let scale = min(size.width / 200, size.height / 140) * Catalog.scale(pet?.stage ?? .grand)
            let origin = CGPoint(x: (size.width - scale * 200) / 2, y: (size.height - scale * 140) / 2)
            func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
                CGPoint(x: origin.x + x * scale, y: origin.y + y * scale)
            }

            let ink = mode == .fullColor ? Color(red: 0.18, green: 0.02, blue: 0) : .primary
            let skin = mode == .fullColor ? skinColor : Color.primary.opacity(0.18)
            let body = Path { path in
                path.move(to: point(22, 104))
                path.addCurve(to: point(178, 104), control1: point(22, 18), control2: point(178, 18))
                for right in stride(from: 178, to: 22, by: -26) {
                    let x = CGFloat(right)
                    path.addCurve(to: point(x - 26, 104), control1: point(x, 134), control2: point(x - 26, 126))
                }
                path.closeSubpath()
            }
            context.fill(body, with: .color(skin))
            context.stroke(body, with: .color(ink), style: StrokeStyle(lineWidth: 5 * scale, lineJoin: .round))

            for x: CGFloat in [76, 124] {
                let topLeft = point(x - 7, 71)
                let eye = Path(ellipseIn: CGRect(origin: topLeft, size: CGSize(width: 14 * scale, height: 14 * scale)))
                context.fill(eye, with: .color(ink))
            }
            let mouth = Path { path in
                path.move(to: point(happy ? 88 : 91, 94))
                path.addQuadCurve(to: point(happy ? 112 : 109, 94), control: point(100, happy ? 114 : 102))
                if happy { path.closeSubpath() }
            }
            if happy {
                context.fill(mouth, with: .color(ink))
            } else {
                context.stroke(mouth, with: .color(ink), style: StrokeStyle(lineWidth: 4 * scale, lineCap: .round))
            }
        }
        .widgetAccentable()
        .accessibilityHidden(true)
    }

    private var skinColor: Color {
        let hex = Catalog.color(pet?.color ?? "peach").hex
        let rgb = UInt32(hex, radix: 16) ?? 0xf6a286
        return Color(
            red: Double((rgb >> 16) & 255) / 255,
            green: Double((rgb >> 8) & 255) / 255,
            blue: Double(rgb & 255) / 255
        )
    }
}
