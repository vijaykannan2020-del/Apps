// Inbox live cricket score: Lock Screen banner + Dynamic Island. Your server pushes each new score (assistant/server, pushgw).
import ActivityKit
import SwiftUI
import WidgetKit

/// Must match ScoreAttributes in modules/inbox-live (same name and fields): iOS pairs them by name.
struct ScoreAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var aName: String
    var aScore: String
    var aBat: Bool
    var bName: String
    var bScore: String
    var bBat: Bool
    var live: Bool
    var note: String
  }
  var matchId: String
}

private let liveRed = Color(red: 1, green: 0.30, blue: 0.30)

private func short(_ name: String) -> String {
  let known = ["India": "IND", "Australia": "AUS", "England": "ENG", "Pakistan": "PAK", "South Africa": "SA", "New Zealand": "NZ",
               "Sri Lanka": "SL", "West Indies": "WI", "Bangladesh": "BAN", "Afghanistan": "AFG", "Ireland": "IRE", "Zimbabwe": "ZIM"]
  for (k, v) in known where name.hasPrefix(k) { return name.hasSuffix("Women") ? v + "-W" : v }
  let words = name.split(separator: " ")
  return words.count > 1 ? String(words.compactMap { $0.first }.prefix(4)).uppercased() : String(name.prefix(4)).uppercased()
}

private struct Side: View {
  let name: String; let score: String; let bat: Bool
  var body: some View {
    HStack(spacing: 6) {
      Text(name).font(.system(size: 15, weight: bat ? .bold : .medium)).lineLimit(1)
      if bat { Circle().fill(liveRed).frame(width: 6, height: 6) }
      Spacer(minLength: 8)
      Text(score.isEmpty ? "–" : score).font(.system(size: 17, weight: .bold)).monospacedDigit()
    }
  }
}

private struct Banner: View {
  let s: ScoreAttributes.ContentState
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        Image(systemName: "cricket.ball.fill").font(.system(size: 12))
        Text(s.live ? "LIVE" : "FINISHED").font(.system(size: 11, weight: .bold)).foregroundStyle(s.live ? liveRed : .secondary)
        Spacer()
        if !s.note.isEmpty { Text(s.note).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1) }
      }
      Side(name: s.aName, score: s.aScore, bat: s.aBat)
      Side(name: s.bName, score: s.bScore, bat: s.bBat)
    }
    .padding(16)
  }
}

struct ScoreLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: ScoreAttributes.self) { ctx in
      Banner(s: ctx.state).activityBackgroundTint(Color.black.opacity(0.75)).activitySystemActionForegroundColor(.white)
    } dynamicIsland: { ctx in
      let s = ctx.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Text(short(s.aName)).font(.headline) }
        DynamicIslandExpandedRegion(.trailing) { Text(short(s.bName)).font(.headline) }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 4) {
            Side(name: s.aName, score: s.aScore, bat: s.aBat)
            Side(name: s.bName, score: s.bScore, bat: s.bBat)
          }
        }
      } compactLeading: {
        Text("\(short(s.aBat || !s.bBat ? s.aName : s.bName))").font(.system(size: 13, weight: .bold))
      } compactTrailing: {
        Text(s.aBat || !s.bBat ? s.aScore : s.bScore).font(.system(size: 13, weight: .bold)).monospacedDigit()
      } minimal: {
        Image(systemName: "cricket.ball.fill").foregroundStyle(s.live ? liveRed : .white)
      }
    }
  }
}

@main
struct ScoreBundle: WidgetBundle {
  var body: some Widget { ScoreLiveActivity() }
}
