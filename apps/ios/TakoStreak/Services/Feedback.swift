import AVFAudio
import SwiftUI
import TakoKit
#if os(iOS)
import UIKit
#endif

@MainActor
final class FeedbackPlayer: ObservableObject {
    static let shared = FeedbackPlayer()

    @Published var soundsOn = UserDefaults.standard.object(forKey: "tako.sounds") as? Bool ?? true {
        didSet { UserDefaults.standard.set(soundsOn, forKey: "tako.sounds") }
    }
    @Published var hapticsOn = UserDefaults.standard.object(forKey: "tako.haptics") as? Bool ?? true {
        didSet { UserDefaults.standard.set(hapticsOn, forKey: "tako.haptics") }
    }

    private struct Note {
        let frequency: Double
        let length: Double
        var offset: Double = 0
        var gain: Double = 0.09
    }

    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1)!
    private var isConnected = false
    private var lastTap = Date.distantPast

    func play(_ feedback: Feedback) {
        if hapticsOn { vibrate(feedback) }
        guard soundsOn else { return }
        switch feedback {
        case .tick: synthesize([Note(frequency: 880, length: 0.035, gain: 0.05)])
        case .toggle: synthesize([Note(frequency: 365, length: 0.065), Note(frequency: 285, length: 0.06, offset: 0.034)])
        case .done: synthesize([Note(frequency: 523, length: 0.14), Note(frequency: 784, length: 0.16, offset: 0.055)])
        case .success:
            synthesize([
                Note(frequency: 523, length: 0.15),
                Note(frequency: 659, length: 0.17, offset: 0.055),
                Note(frequency: 784, length: 0.23, offset: 0.105),
                Note(frequency: 1047, length: 0.25, offset: 0.17, gain: 0.05),
            ])
        case .error: synthesize([Note(frequency: 262, length: 0.12), Note(frequency: 208, length: 0.13, offset: 0.055)])
        }
    }

    func tap() {
        guard Date().timeIntervalSince(lastTap) > 0.07 else { return }
        lastTap = Date()
        if hapticsOn { vibrate(.tick) }
        if soundsOn { synthesize([Note(frequency: 310, length: 0.05, gain: 0.08)]) }
    }

    private func synthesize(_ notes: [Note]) {
        let rate = format.sampleRate
        let duration = notes.map { $0.offset + $0.length }.max() ?? 0
        let count = AVAudioFrameCount((duration * rate).rounded(.up))
        guard count > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count),
              let samples = buffer.floatChannelData?[0] else { return }
        buffer.frameLength = count
        for index in 0 ..< Int(count) {
            let time = Double(index) / rate
            var sample = 0.0
            for note in notes {
                let elapsed = time - note.offset
                if elapsed >= 0, elapsed < note.length {
                    let attack = min(elapsed / 0.004, 1)
                    let decay = pow(1 - elapsed / note.length, 3)
                    sample += sin(2 * .pi * note.frequency * elapsed) * attack * decay * note.gain
                }
            }
            samples[index] = Float(sample)
        }

        do {
            if !isConnected {
                #if os(iOS)
                try AVAudioSession.sharedInstance().setCategory(.ambient)
                #endif
                engine.attach(player)
                engine.connect(player, to: engine.mainMixerNode, format: format)
                isConnected = true
            }
            if !engine.isRunning { try engine.start() }
            player.scheduleBuffer(buffer, at: nil, options: .interrupts)
            if !player.isPlaying { player.play() }
        } catch {
            // Feedback is optional when an audio route cannot be opened.
        }
    }

    private func vibrate(_ feedback: Feedback) {
        #if os(iOS)
        switch feedback {
        case .tick, .toggle:
            UISelectionFeedbackGenerator().selectionChanged()
        case .done:
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        case .success, .error:
            UINotificationFeedbackGenerator().notificationOccurred(feedback == .success ? .success : .error)
        }
        #endif
    }
}
