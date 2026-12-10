// Shared by the app and the "recording" Live Activity extension (@bacons/apple-targets links _shared into both).
import ActivityKit
import AppIntents
import Foundation

/// The Live Activity shown while SayIt listens in the background (Dynamic Island + Lock Screen).
/// iOS needs one running for the whole recording when it's started from a shortcut (AudioRecordingIntent).
struct SayItAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// listening · working · copied · empty · failed
    var phase: String
    var text: String
    var startedAt: Date
  }
}

/// The Stop button on the Live Activity. Runs inside the app; the app's background dictation listens for it.
struct StopDictationIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Stop dictation"
  static var isDiscoverable: Bool = false

  func perform() async throws -> some IntentResult {
    NotificationCenter.default.post(name: Notification.Name("SayItStop"), object: nil)
    // Give the app time to transcribe and copy before the intent ends.
    for _ in 0..<150 {
      if !UserDefaults.standard.bool(forKey: "sayit.bg.recording") && !UserDefaults.standard.bool(forKey: "sayit.bg.busy") { break }
      try? await Task.sleep(nanoseconds: 200_000_000)
    }
    return .result()
  }
}
