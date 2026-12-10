import AppIntents
import Foundation

/// "Dictate with SayIt": opens SayIt and starts listening (run again to stop).
/// Shows up in Shortcuts, the Action Button, Back Tap, Control Center and Siri.
@available(iOS 16.0, *)
struct DictateIntent: AppIntent {
  static var title: LocalizedStringResource = "Dictate with SayIt"
  static var description = IntentDescription("Talk, and your words are turned into text on this device and copied to the clipboard.")
  static var openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "sayit.pendingToggle")
    NotificationCenter.default.post(name: Notification.Name("SayItToggle"), object: nil)
    return .result()
  }
}

@available(iOS 16.0, *)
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
