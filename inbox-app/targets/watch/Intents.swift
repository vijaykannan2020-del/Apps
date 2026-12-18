// "Hey Siri, record with Inbox", and the Action button on Apple Watch Ultra (Settings › Action Button › Shortcut).
import AppIntents

struct ToggleRecordingIntent: AppIntent {
  static var title: LocalizedStringResource = "Start or stop recording"
  static var description = IntentDescription("Starts a desk recording in Inbox, or stops the one that is running.")
  static var openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    Recorder.shared.toggle()
    return .result()
  }
}

struct InboxShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: ToggleRecordingIntent(),
                phrases: ["Record with \(.applicationName)", "Start \(.applicationName) recording", "Stop \(.applicationName) recording"],
                shortTitle: "Record", systemImageName: "mic.fill")
  }
}
