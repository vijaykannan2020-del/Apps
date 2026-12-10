import ActivityKit
import AppIntents
import AVFoundation
import Foundation
internal import SayItEngine
import UIKit

/// "Dictate with SayIt": starts listening WITHOUT opening the app (run again to stop).
/// It's an AudioRecordingIntent (iOS 18), so iOS lets it use the mic from the background as long as
/// a Live Activity runs (targets/recording). Text is copied to the clipboard when it stops.
/// Shows up in Shortcuts, the Action Button, Back Tap and Siri.
// Also a LiveActivityIntent: that's what lets a background app start its Live Activity.
struct DictateIntent: AudioRecordingIntent, LiveActivityIntent {
  static var title: LocalizedStringResource = "Dictate with SayIt"
  static var description = IntentDescription("Talk, and your words are turned into text on this device and copied to the clipboard.")

  @MainActor
  func perform() async throws -> some IntentResult {
    try await BackgroundDictation.shared.toggle()
    return .result()
  }
}

struct SayItShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: DictateIntent(),
      phrases: ["Dictate with \(.applicationName)", "Start \(.applicationName)"],
      shortTitle: "Dictate",
      systemImageName: "waveform"
    )
  }
}

enum DictationError: Error, CustomLocalizedStringResourceConvertible {
  case micOff
  case liveActivitiesOff
  case start(String)
  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .micOff: return "Open SayIt once and allow the microphone."
    case .liveActivitiesOff: return "Turn on Live Activities for SayIt (Settings › SayIt › Live Activities)."
    case .start(let m): return LocalizedStringResource(stringLiteral: m)
    }
  }
}

/// Records with the shared speech engine while the app stays in the background, stops on a pause
/// (or on Stop / running the shortcut again), transcribes on the iPhone and copies the text.
@MainActor
final class BackgroundDictation {
  static let shared = BackgroundDictation()

  private let engine = SpeechEngine.shared
  private let defaults = UserDefaults.standard
  private var recording = false
  private var busy = false
  private var timer: Timer?
  private var heard = false
  private var quietSince: Date?
  private var startedAt = Date()
  private var activity: Activity<SayItAttributes>?
  private var stopObserver: NSObjectProtocol?

  private static let silence: TimeInterval = 1.8
  private static let maxLength: TimeInterval = 5 * 60

  private init() {
    defaults.set(false, forKey: "sayit.bg.recording")
    defaults.set(false, forKey: "sayit.bg.busy")
    // Stop button on the Live Activity, or the in-app mic button while this is recording.
    stopObserver = NotificationCenter.default.addObserver(forName: Notification.Name("SayItStop"), object: nil, queue: .main) { _ in
      Task { @MainActor in _ = await BackgroundDictation.shared.finish() }
    }
  }

  func toggle() async throws {
    if recording { _ = await finish(); return }
    if busy { return }
    try await start()
  }

  private func start() async throws {
    guard AVAudioApplication.shared.recordPermission == .granted else { throw DictationError.micOff }
    // iOS only lets a background app turn the mic on while its Live Activity is showing,
    // so start the Live Activity first, then the mic (with a couple of retries while it settles).
    startedAt = Date()
    try startActivity()
    var lastError: Error?
    for attempt in 0..<4 {
      do { try engine.startRecording(); lastError = nil; break } catch {
        lastError = error
        engine.cancel()
        try? await Task.sleep(nanoseconds: UInt64(150_000_000 * (attempt + 1)))
      }
    }
    if let lastError {
      end("failed", "Couldn't start the mic")
      throw DictationError.start(lastError.localizedDescription)
    }
    recording = true
    heard = false
    quietSince = nil
    defaults.set(true, forKey: "sayit.bg.recording")
    announce("listening")
    // Load the model while you talk, so the text is ready sooner.
    Task.detached(priority: .userInitiated) { try? await SpeechEngine.shared.prepare() }
    let t = Timer(timeInterval: 0.1, repeats: true) { _ in
      Task { @MainActor in BackgroundDictation.shared.tick() }
    }
    RunLoop.main.add(t, forMode: .common)
    timer = t
  }

  private func tick() {
    guard recording else { return }
    let now = Date()
    if now.timeIntervalSince(startedAt) > Self.maxLength { Task { _ = await finish() }; return }
    let autoStop = defaults.object(forKey: "sayit.autoStop") as? Bool ?? true
    guard autoStop else { return }
    let level = engine.level()
    if level > 0.28 {
      heard = true
      quietSince = nil
    } else if heard {
      if let q = quietSince {
        if now.timeIntervalSince(q) > Self.silence { Task { _ = await finish() } }
      } else {
        quietSince = now
      }
    }
  }

  @discardableResult
  func finish() async -> String {
    guard recording else { return "" }
    recording = false
    busy = true
    timer?.invalidate()
    timer = nil
    defaults.set(true, forKey: "sayit.bg.busy")
    defaults.set(false, forKey: "sayit.bg.recording")
    // Once the mic stops, iOS may pause the app: ask for time to finish transcribing.
    var bg = UIBackgroundTaskIdentifier.invalid
    bg = UIApplication.shared.beginBackgroundTask(withName: "SayIt transcribe") {
      UIApplication.shared.endBackgroundTask(bg)
    }
    defer {
      busy = false
      defaults.set(false, forKey: "sayit.bg.busy")
      if bg != .invalid { UIApplication.shared.endBackgroundTask(bg) }
    }
    update("working", "")
    announce("working")
    do {
      let text = try await engine.stopAndTranscribe()
      if text.isEmpty {
        end("empty", "")
        announce("empty")
        return ""
      }
      UIPasteboard.general.string = text
      saveClip(text)
      end("copied", text)
      announce("copied", text)
      return text
    } catch {
      end("failed", error.localizedDescription)
      announce("failed", error.localizedDescription)
      return ""
    }
  }

  // MARK: Live Activity

  private func state(_ phase: String, _ text: String) -> ActivityContent<SayItAttributes.ContentState> {
    ActivityContent(state: .init(phase: phase, text: String(text.prefix(140)), startedAt: startedAt), staleDate: nil)
  }

  private func startActivity() throws {
    for old in Activity<SayItAttributes>.activities {
      Task { await old.end(nil, dismissalPolicy: .immediate) }
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { throw DictationError.liveActivitiesOff }
    do {
      activity = try Activity.request(attributes: SayItAttributes(), content: state("listening", ""), pushType: nil)
    } catch {
      // Show iOS's own reason so we can tell what's blocking it.
      throw DictationError.start("Couldn't show the recording pill: \(error.localizedDescription) [\(String(describing: error))]")
    }
  }

  private func update(_ phase: String, _ text: String) {
    guard let a = activity else { return }
    let c = state(phase, text)
    Task { await a.update(c) }
  }

  private func end(_ phase: String, _ text: String) {
    guard let a = activity else { return }
    activity = nil
    let c = state(phase, text)
    Task { await a.end(c, dismissalPolicy: .after(Date().addingTimeInterval(4))) }
  }

  // MARK: Tell the app (history + on-screen state)

  private func saveClip(_ text: String) {
    var list = defaults.array(forKey: "sayit.bg.clips") as? [[String: Any]] ?? []
    list.append(["text": text, "at": Date().timeIntervalSince1970 * 1000])
    defaults.set(Array(list.suffix(50)), forKey: "sayit.bg.clips")
  }

  private func announce(_ phase: String, _ text: String = "") {
    NotificationCenter.default.post(name: Notification.Name("SayItBackground"), object: nil, userInfo: ["phase": phase, "text": text])
  }
}
