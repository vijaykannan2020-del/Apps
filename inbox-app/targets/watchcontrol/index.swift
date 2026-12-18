// The Record button outside the app: put it on the Action button (Settings › Action Button), in Control Center,
// or on a watch face. Pressing it opens Inbox on the watch and starts (or stops) recording.
import AppIntents
import SwiftUI
import WidgetKit

/// Same name and shape as in the watch app (targets/watch/Intents.swift): the app runs it when the control is pressed.
struct ToggleRecordingIntent: AppIntent {
  static var title: LocalizedStringResource = "Start or stop recording"
  static var description = IntentDescription("Starts a desk recording in Inbox, or stops the one that is running.")
  static var openAppWhenRun: Bool = true
  func perform() async throws -> some IntentResult { .result() }
}

struct RecordControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "com.vijaykannan.myinbox.record") {
      ControlWidgetButton(action: ToggleRecordingIntent()) {
        Label("Record", systemImage: "mic.fill")
      }
    }
    .displayName("Record")
    .description("Start or stop an Inbox desk recording.")
  }
}

struct FaceEntry: TimelineEntry { let date: Date }
struct FaceProvider: TimelineProvider {
  func placeholder(in context: Context) -> FaceEntry { FaceEntry(date: .now) }
  func getSnapshot(in context: Context, completion: @escaping (FaceEntry) -> Void) { completion(FaceEntry(date: .now)) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<FaceEntry>) -> Void) { completion(Timeline(entries: [FaceEntry(date: .now)], policy: .never)) }
}

struct RecordFace: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "com.vijaykannan.myinbox.recordface", provider: FaceProvider()) { _ in
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "mic.fill").font(.system(size: 20, weight: .semibold)).foregroundStyle(Color(red: 1, green: 0.3, blue: 0.3))
      }
      .widgetURL(URL(string: "inboxwatch://record"))
      .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName("Record")
    .description("Tap to start or stop an Inbox recording.")
    .supportedFamilies([.accessoryCircular, .accessoryCorner])
  }
}

@main
struct InboxWatchWidgets: WidgetBundle {
  var body: some Widget {
    RecordControl()
    RecordFace()
  }
}
