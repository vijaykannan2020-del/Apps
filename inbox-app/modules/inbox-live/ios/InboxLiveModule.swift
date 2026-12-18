// Starts and ends the live cricket score on the Lock Screen / Dynamic Island, and hands JavaScript the push token
// that your server uses to send each new score (the app does not need to run for the updates).
import ActivityKit
import ExpoModulesCore
import Foundation
import WatchConnectivity

/// Must match ScoreAttributes in targets/score/index.swift (same name and fields): iOS pairs them by name.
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

public class InboxLiveModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InboxLive")
    Events("onToken")

    // Hands your server and sign-in to Inbox on Apple Watch (it keeps the latest; nothing to type on the watch).
    Function("sendToWatch") { (server: String, token: String) in
      WatchLink.shared.send(["server": server, "token": token])
    }

    Function("supported") { () -> Bool in
      if #available(iOS 16.2, *) { return ActivityAuthorizationInfo().areActivitiesEnabled }
      return false
    }

    Function("following") { () -> [String] in
      if #available(iOS 16.2, *) { return Activity<ScoreAttributes>.activities.map { $0.attributes.matchId } }
      return []
    }

    AsyncFunction("start") { (matchId: String, s: [String: Any]) async throws -> Void in
      guard #available(iOS 16.2, *) else { throw Exception(name: "Old", description: "Needs iOS 16.2 or later") }
      for old in Activity<ScoreAttributes>.activities where old.attributes.matchId == matchId {
        await old.end(nil, dismissalPolicy: .immediate)
      }
      let state = ScoreAttributes.ContentState(
        aName: s["aName"] as? String ?? "", aScore: s["aScore"] as? String ?? "", aBat: s["aBat"] as? Bool ?? false,
        bName: s["bName"] as? String ?? "", bScore: s["bScore"] as? String ?? "", bBat: s["bBat"] as? Bool ?? false,
        live: s["live"] as? Bool ?? true, note: s["note"] as? String ?? "")
      let activity = try Activity.request(attributes: ScoreAttributes(matchId: matchId),
                                          content: ActivityContent(state: state, staleDate: Date().addingTimeInterval(30 * 60)),
                                          pushType: .token)
      Task {
        for await data in activity.pushTokenUpdates {
          let token = data.map { String(format: "%02x", $0) }.joined()
          self.sendEvent("onToken", ["matchId": matchId, "token": token])
        }
      }
    }

    AsyncFunction("stop") { (matchId: String) async -> Void in
      guard #available(iOS 16.2, *) else { return }
      for a in Activity<ScoreAttributes>.activities where a.attributes.matchId == matchId {
        await a.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
}

final class WatchLink: NSObject, WCSessionDelegate {
  static let shared = WatchLink()
  private var pending: [String: Any]?

  func send(_ context: [String: Any]) {
    guard WCSession.isSupported() else { return }
    let s = WCSession.default
    pending = context
    if s.delegate == nil { s.delegate = self }
    if s.activationState == .activated { flush(s) } else { s.activate() }
  }

  private func flush(_ s: WCSession) {
    guard let c = pending, s.isPaired, s.isWatchAppInstalled else { return }
    try? s.updateApplicationContext(c)
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) { flush(session) }
  func sessionWatchStateDidChange(_ session: WCSession) { flush(session) }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
