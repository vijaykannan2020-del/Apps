// SayIt Live Activity: shows while SayIt listens in the background, then "Copied" for a few seconds.
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

private let rec = Color(red: 1, green: 0.353, blue: 0.373)      // #FF5A5F
private let accent = Color(red: 0.302, green: 0.851, blue: 0.62) // #4DD99E

private func icon(_ phase: String) -> String {
  switch phase {
  case "listening": return "waveform"
  case "working": return "ellipsis"
  case "copied": return "checkmark.circle.fill"
  default: return "exclamationmark.circle"
  }
}

private func phaseColor(_ phase: String) -> Color {
  switch phase {
  case "listening": return rec
  case "copied", "working": return accent
  default: return .orange
  }
}

private func status(_ s: SayItAttributes.ContentState) -> String {
  switch s.phase {
  case "listening": return "Listening · pause or tap Stop"
  case "working": return "Turning speech into text…"
  case "copied": return "Copied · paste anywhere"
  case "empty": return "Didn't catch that"
  default: return s.text.isEmpty ? "Something went wrong" : s.text
  }
}

struct StopButton: View {
  var body: some View {
    Button(intent: StopDictationIntent()) {
      Label("Stop", systemImage: "stop.fill").font(.subheadline.weight(.semibold)).labelStyle(.titleAndIcon)
    }
    .tint(rec)
  }
}

struct LockView: View {
  let s: SayItAttributes.ContentState
  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: icon(s.phase)).font(.title2).foregroundStyle(phaseColor(s.phase))
        .symbolEffect(.variableColor.iterative, isActive: s.phase == "listening")
      VStack(alignment: .leading, spacing: 2) {
        Text("SayIt").font(.headline).foregroundStyle(.white)
        Text(s.phase == "copied" && !s.text.isEmpty ? s.text : status(s))
          .font(.subheadline).foregroundStyle(.white.opacity(0.7)).lineLimit(2)
      }
      Spacer(minLength: 8)
      if s.phase == "listening" {
        VStack(alignment: .trailing, spacing: 6) {
          Text(s.startedAt, style: .timer).font(.body.monospacedDigit()).foregroundStyle(.white).multilineTextAlignment(.trailing).frame(width: 56)
          StopButton()
        }
      }
    }
    .padding(16)
  }
}

struct SayItLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: SayItAttributes.self) { ctx in
      LockView(s: ctx.state)
        .activityBackgroundTint(Color(red: 0.04, green: 0.04, blue: 0.05))
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { ctx in
      let s = ctx.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Image(systemName: icon(s.phase)).font(.title2).foregroundStyle(phaseColor(s.phase)).padding(.leading, 6)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if s.phase == "listening" {
            Text(s.startedAt, style: .timer).font(.title3.monospacedDigit()).multilineTextAlignment(.trailing).frame(width: 64).padding(.trailing, 6)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack {
            Text(s.phase == "copied" && !s.text.isEmpty ? s.text : status(s)).font(.subheadline).foregroundStyle(.white.opacity(0.75)).lineLimit(2)
            Spacer()
            if s.phase == "listening" { StopButton() }
          }
          .padding(.horizontal, 6)
        }
      } compactLeading: {
        Image(systemName: icon(s.phase)).foregroundStyle(phaseColor(s.phase))
          .symbolEffect(.variableColor.iterative, isActive: s.phase == "listening")
      } compactTrailing: {
        if s.phase == "listening" {
          Text(s.startedAt, style: .timer).monospacedDigit().frame(width: 40).foregroundStyle(rec)
        } else {
          Image(systemName: s.phase == "copied" ? "doc.on.clipboard" : "hourglass").foregroundStyle(phaseColor(s.phase))
        }
      } minimal: {
        Image(systemName: icon(s.phase)).foregroundStyle(phaseColor(s.phase))
      }
      .widgetURL(URL(string: "sayit://open"))
      .keylineTint(phaseColor(s.phase))
    }
  }
}

@main
struct SayItWidgets: WidgetBundle {
  var body: some Widget {
    SayItLiveActivity()
  }
}
