// Reply / Mark as read straight from a notification. iOS wakes Inbox in the background for a moment; this sends the
// message to your server right away with the saved sign-in (JavaScript may not be running yet), so the app never opens.
import ExpoModulesCore
import ExpoNotifications
import Foundation
import Security
import UIKit
import UserNotifications

private let kServer = "inbox.reply.server", kToken = "inbox.reply.token", kUser = "inbox.reply.user"
/// Shared with the quick-reply view (targets/notifycontent) so it can send without the app.
private let keychainGroup = "95A592GEVD.com.vijaykannan.myinbox.shared"

private func keychainQuery(_ account: String = "session") -> [String: Any] {
  [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "inbox.reply", kSecAttrAccount as String: account, kSecAttrAccessGroup as String: keychainGroup]
}
private func keychainSave(_ json: [String: String], account: String = "session") {
  guard let data = try? JSONSerialization.data(withJSONObject: json) else { return }
  SecItemDelete(keychainQuery(account) as CFDictionary)
  var add = keychainQuery(account)
  add[kSecValueData as String] = data
  add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
  SecItemAdd(add as CFDictionary, nil)
}

final class ReplyHandler: NotificationDelegate {
  static let shared = ReplyHandler()
  private var added = false
  /// Replies sent here, so JavaScript doesn't send them a second time.
  var handled = Set<String>()

  func install() {
    if added { return }
    added = true
    NotificationCenterManager.shared.addDelegate(self)
  }

  func didReceive(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) -> Bool {
    let action = response.actionIdentifier
    guard action == "reply" || action == "read" else { return false }
    let info = response.notification.request.content.userInfo
    guard let room = (info["room_id"] as? String) ?? ((info["body"] as? [String: Any])?["room_id"] as? String) else { return false }
    let event = (info["event_id"] as? String) ?? ((info["body"] as? [String: Any])?["event_id"] as? String)
    let d = UserDefaults.standard
    guard let server = d.string(forKey: kServer), let token = d.string(forKey: kToken) else { return false }
    handled.insert(response.notification.request.identifier)

    let app = UIApplication.shared
    var task: UIBackgroundTaskIdentifier = .invalid
    task = app.beginBackgroundTask(withName: "inbox-reply") { app.endBackgroundTask(task); task = .invalid }
    let group = DispatchGroup()
    let enc: (String) -> String = { $0.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/?#[]@!$&'()*+,;=:"))) ?? $0 }

    if action == "reply", let text = (response as? UNTextInputNotificationResponse)?.userText.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
      let content: [String: Any] = ["msgtype": "m.text", "body": text]
      let txn = "nr\(Int(Date().timeIntervalSince1970 * 1000))"
      call(server + "/_matrix/client/v3/rooms/\(enc(room))/send/m.room.message/\(txn)", "PUT", token, content, group)
    }
    if let event = event {
      call(server + "/_matrix/client/v3/rooms/\(enc(room))/read_markers", "POST", token, ["m.fully_read": event, "m.read": event], group)
    }
    group.notify(queue: .main) {
      if task != .invalid { app.endBackgroundTask(task); task = .invalid }
    }
    return true
  }

  private func call(_ url: String, _ method: String, _ token: String, _ body: [String: Any], _ g: DispatchGroup) {
    guard let u = URL(string: url) else { return }
    var req = URLRequest(url: u, timeoutInterval: 20)
    req.httpMethod = method
    req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = try? JSONSerialization.data(withJSONObject: body)
    g.enter()
    URLSession.shared.dataTask(with: req) { _, _, _ in g.leave() }.resume()
  }
}

public class InboxReplyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InboxReply")
    OnCreate { ReplyHandler.shared.install() }

    // Saved on this iPhone only, so a reply can go out before the app has fully started.
    Function("setSession") { (server: String, token: String, user: String) in
      let d = UserDefaults.standard
      d.set(server, forKey: kServer); d.set(token, forKey: kToken); d.set(user, forKey: kUser)
      keychainSave(["server": server, "token": token, "user": user])
    }
    Function("clearSession") { () in
      let d = UserDefaults.standard
      d.removeObject(forKey: kServer); d.removeObject(forKey: kToken); d.removeObject(forKey: kUser)
      SecItemDelete(keychainQuery() as CFDictionary)
    }
    // This build has the WhatsApp-style quick reply view (press and hold a notification → keyboard already open)
    Function("hasQuickReply") { () -> Bool in true }
    // Inbox's text size (Accounts → Text size), so the quick reply view matches the chat screen
    Function("setTextScale") { (scale: Double) in keychainSave(["scale": String(scale)], account: "scale") }
    Function("wasHandled") { (id: String) -> Bool in ReplyHandler.shared.handled.contains(id) }
  }
}
