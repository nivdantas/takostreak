import SwiftUI
import TakoKit

/// The web mascot redrawn at the same proportions using SwiftUI paths.
struct TakoView: View {
    var look: PetLook
    var stage: Stage = .grand
    var mood: Mood = .idle
    var cheer: Int = 0
    var interactive: Bool = true

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hopping = false
    @State private var hops = 0

    var body: some View {
        Group {
            if interactive {
                Button {
                    FeedbackPlayer.shared.tap()
                    hops += 1
                } label: {
                    art
                }
                .buttonStyle(.plain)
            } else {
                art
            }
        }
        .accessibilityLabel("\(look.name), \(moodLabel)")
        .task(id: [cheer, hops]) {
            guard !reduceMotion, cheer != 0 || hops != 0 else { return }
            withAnimation(.easeOut(duration: 0.19)) { hopping = true }
            do { try await Task.sleep(for: .milliseconds(190)) }
            catch { return }
            withAnimation(.spring(response: 0.32, dampingFraction: 0.55)) { hopping = false }
        }
    }

    private var art: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 24, paused: reduceMotion || !interactive)) { frame in
            let time = frame.date.timeIntervalSinceReferenceDate
            let animate = !reduceMotion && interactive
            let blink = animate && time.truncatingRemainder(dividingBy: 5) < 0.13
            let bob = animate ? sin(time * .pi * 2 / 4.5) * 2.2 : 0
            TakoArt(look: look, stage: stage, mood: mood, blink: blink)
                .offset(y: bob)
        }
        .scaleEffect(x: hopping ? 0.96 : 1, y: hopping ? 1.05 : 1, anchor: .bottom)
        .offset(y: hopping ? -12 : 0)
        .aspectRatio(200.0 / 170.0, contentMode: .fit)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(interactive ? [] : .isImage)
    }

    private var moodLabel: String {
        switch mood {
        case .idle: "ready"
        case .happy: "happy"
        case .shy: "eyes closed"
        case .sleepy: "sleepy"
        case .sad: "a little sad"
        }
    }

    /// A habit's own Tako, in its current mood.
    init(look: PetLook, stage: Stage = .grand, mood: Mood = .idle, cheer: Int = 0, interactive: Bool = true) {
        self.look = look
        self.stage = stage
        self.mood = mood
        self.cheer = cheer
        self.interactive = interactive
    }

    init(habit: Habit, cheer: Int = 0, interactive: Bool = true) {
        self.init(look: habit.pet.look, stage: habit.pet.stage, mood: habit.mood, cheer: cheer, interactive: interactive)
    }
}

private struct TakoArt: View {
    let look: PetLook
    let stage: Stage
    let mood: Mood
    let blink: Bool

    private let ink = Theme.petLine

    var body: some View {
        Canvas { context, size in
            var pen = context
            pen.scaleBy(x: size.width / 200, y: size.height / 170)
            if stage == .legend {
                pen.fill(oval(x: 100, y: 86, r: 81), with: .color(Theme.accent.opacity(0.13)))
            }
            if mood == .happy || stage == .legend {
                for point in [CGPoint(x: 30, y: 41), CGPoint(x: 170, y: 32), CGPoint(x: 103, y: 11)] {
                    stroke(polyline([(point.x - 5, point.y), (point.x + 5, point.y)]), in: pen, color: Theme.accent)
                    stroke(polyline([(point.x, point.y - 5), (point.x, point.y + 5)]), in: pen, color: Theme.accent)
                }
            }

            let scale = Catalog.scale(stage)
            pen.translateBy(x: 100 * (1 - scale), y: 130 * (1 - scale))
            pen.scaleBy(x: scale, y: scale)
            let skin = silhouette
            pen.fill(skin, with: .color(Theme.skin(look.color)))
            drawPattern(in: pen, silhouette: skin)
            stroke(skin, in: pen)

            for x: CGFloat in [58, 142] {
                let cheek = Path(ellipseIn: CGRect(x: x - 11, y: 87, width: 22, height: 14))
                pen.fill(cheek, with: .color(Theme.tako500.opacity(0.32)))
            }
            drawFace(in: pen)
            drawAccessory(in: pen)

            if mood == .sleepy {
                pen.draw(Text("z").font(Theme.serif(30)).foregroundStyle(Theme.textMuted), at: CGPoint(x: 157, y: 32))
            }
        }
    }

    private var silhouette: Path {
        Path { path in
            path.move(to: CGPoint(x: 22, y: 104))
            path.addCurve(to: CGPoint(x: 178, y: 104), control1: CGPoint(x: 22, y: 18), control2: CGPoint(x: 178, y: 18))
            for x in stride(from: 178, through: 48, by: -26) {
                path.addCurve(
                    to: CGPoint(x: x - 26, y: 104),
                    control1: CGPoint(x: x, y: 134),
                    control2: CGPoint(x: x - 26, y: 126)
                )
            }
            path.closeSubpath()
        }
    }

    private func drawPattern(in context: GraphicsContext, silhouette: Path) {
        var pen = context
        pen.clip(to: silhouette)
        switch look.pattern {
        case "freckles":
            for (index, x) in [52.0, 58, 64, 136, 142, 148].enumerated() {
                pen.fill(oval(x: x, y: index % 3 == 1 ? 84 : 88, r: 2.2), with: .color(ink.opacity(0.35)))
            }
        case "spots":
            for (x, y, radius) in [(58.0, 62.0, 9.0), (100, 50, 7), (142, 64, 10), (122, 102, 6), (76, 104, 7)] {
                pen.fill(oval(x: x, y: y, r: radius), with: .color(ink.opacity(0.14)))
            }
        case "stripes":
            for (y, rise) in [(52.0, 26.0), (64, 22), (110, -12)] {
                let stripe = Path { path in
                    path.move(to: CGPoint(x: 10, y: y))
                    path.addQuadCurve(to: CGPoint(x: 190, y: y), control: CGPoint(x: 100, y: y - rise))
                }
                stroke(stripe, in: pen, color: ink.opacity(0.14), width: 7)
            }
        default: break
        }
    }

    private func drawFace(in pen: GraphicsContext) {
        let eyeWidth: CGFloat = mood == .happy ? 15 : 14
        let eyeHeight: CGFloat = mood == .shy || blink ? 2.5 : mood == .sleepy ? 5 : eyeWidth
        for x: CGFloat in [76, 124] {
            pen.fill(
                Path(ellipseIn: CGRect(x: x - eyeWidth / 2, y: 78 - eyeHeight / 2, width: eyeWidth, height: eyeHeight)),
                with: .color(ink)
            )
        }

        let (x, y, depth): (CGFloat, CGFloat, CGFloat) = switch mood {
        case .idle: (9, 94, 8)
        case .happy: (12, 92, 16)
        case .shy: (7, 95, 5)
        case .sleepy: (5, 96, 3)
        case .sad: (10, 100, -9)
        }
        let mouth = Path { path in
            path.move(to: CGPoint(x: 100 - x, y: y))
            path.addQuadCurve(to: CGPoint(x: 100 + x, y: y), control: CGPoint(x: 100, y: y + depth))
            if mood == .happy { path.closeSubpath() }
        }
        if mood == .happy { pen.fill(mouth, with: .color(ink)) }
        stroke(mouth, in: pen)
    }

    private func drawAccessory(in pen: GraphicsContext) {
        switch look.accessory {
        case "bow":
            let pink = Color(hex: "f2a7bb")
            fill(polyline([(140, 46), (122, 34), (122, 58)], closed: true), with: pink, in: pen)
            fill(polyline([(140, 46), (158, 34), (158, 58)], closed: true), with: pink, in: pen)
            fill(oval(x: 140, y: 46, r: 5), with: pink, in: pen)
        case "leaf":
            stroke(polyline([(100, 41), (106, 25)]), in: pen, width: 2.5)
            let leaf = Path { path in
                path.move(to: CGPoint(x: 106, y: 25))
                path.addQuadCurve(to: CGPoint(x: 130, y: 15), control: CGPoint(x: 112, y: 10))
                path.addQuadCurve(to: CGPoint(x: 106, y: 25), control: CGPoint(x: 122, y: 32))
                path.closeSubpath()
            }
            fill(leaf, with: Color(hex: "7cc597"), in: pen)
        case "cap":
            let cap = Path { path in
                path.move(to: CGPoint(x: 50, y: 60))
                path.addCurve(to: CGPoint(x: 150, y: 60), control1: CGPoint(x: 56, y: 24), control2: CGPoint(x: 144, y: 24))
                path.closeSubpath()
            }
            fill(cap, with: Theme.tako500, in: pen)
            fill(polyline([(146, 57), (171, 60), (182, 70), (160, 71), (142, 64)], closed: true), with: Theme.tako500, in: pen)
            fill(oval(x: 100, y: 30, r: 4), with: Theme.tako500, in: pen)
        case "glasses":
            fill(oval(x: 76, y: 78, r: 15), with: .white.opacity(0.28), in: pen)
            fill(oval(x: 124, y: 78, r: 15), with: .white.opacity(0.28), in: pen)
            stroke(polyline([(91, 77), (100, 74), (109, 77)]), in: pen, width: 2.5)
        case "scarf":
            let scarf = Path { path in
                path.move(to: CGPoint(x: 28, y: 100))
                path.addQuadCurve(to: CGPoint(x: 172, y: 100), control: CGPoint(x: 100, y: 118))
                path.addLine(to: CGPoint(x: 172, y: 112))
                path.addQuadCurve(to: CGPoint(x: 28, y: 112), control: CGPoint(x: 100, y: 130))
                path.closeSubpath()
            }
            fill(scarf, with: Theme.tako500, in: pen)
            fill(polyline([(138, 112), (144, 136), (156, 134), (152, 108)], closed: true), with: Theme.tako500, in: pen)
        case "flower":
            for index in 0..<5 {
                let angle = Double(index) * .pi * 2 / 5
                fill(oval(x: 64 + cos(angle) * 8, y: 42 + sin(angle) * 8, r: 6), with: .white, in: pen)
            }
            fill(oval(x: 64, y: 42, r: 5), with: Color(hex: "f6d67a"), in: pen)
        case "crown":
            fill(polyline([(76, 44), (80, 18), (92, 32), (100, 14), (108, 32), (120, 18), (124, 44)], closed: true),
                 with: Color(hex: "f6c84a"), in: pen)
        default: break
        }
    }

    private func fill(_ path: Path, with color: Color, in pen: GraphicsContext) {
        pen.fill(path, with: .color(color))
        stroke(path, in: pen, width: 2.5)
    }

    private func stroke(_ path: Path, in pen: GraphicsContext, color: Color? = nil, width: CGFloat = 3) {
        pen.stroke(path, with: .color(color ?? ink), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
    }

    private func oval(x: CGFloat, y: CGFloat, r: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
    }

    private func polyline(_ points: [(CGFloat, CGFloat)], closed: Bool = false) -> Path {
        Path { path in
            path.addLines(points.map { CGPoint(x: $0.0, y: $0.1) })
            if closed { path.closeSubpath() }
        }
    }
}
