// The watch's sign-in: Inbox on the iPhone hands over your server and sign-in (WatchConnectivity). Nothing to type.
import Foundation
import WatchConnectivity

final class InboxLink: NSObject, ObservableObject, WCSessionDelegate {
  static let shared = InboxLink()
  @Published private(set) var server: String = UserDefaults.standard.string(forKey: "server") ?? ""
  @Published private(set) var token: String = UserDefaults.standard.string(forKey: "token") ?? ""
  var ready: Bool { !server.isEmpty && !token.isEmpty }

  override private init() {
    super.init()
    if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
  }

  static let defaultServer = "https://vijayinbox.duckdns.org"

  /// Signed in with the code typed in Inbox (Recordings › Watch).
  func save(server: String, token: String) { take(["server": server, "token": token]) }

  private func take(_ c: [String: Any]) {
    guard let s = c["server"] as? String, let t = c["token"] as? String, !s.isEmpty, !t.isEmpty else { return }
    UserDefaults.standard.set(s, forKey: "server"); UserDefaults.standard.set(t, forKey: "token")
    DispatchQueue.main.async { self.server = s; self.token = t; Recorder.shared.sendWaiting() }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    take(session.receivedApplicationContext)
  }
  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { take(applicationContext) }
}

enum ApiError: LocalizedError {
  case notLinked, status(Int, String)
  var errorDescription: String? {
    switch self {
    case .notLinked: return "Open Inbox on your iPhone once to connect."
    case .status(let c, let m): return m.isEmpty ? "Server said \(c)" : m
    }
  }
}

/** Calls to your Inbox server, signed in as you. */
enum Api {
  static func request(_ path: String, method: String = "GET", body: [String: Any]? = nil) async throws -> Data {
    let l = InboxLink.shared
    guard l.ready, let url = URL(string: l.server + path) else { throw ApiError.notLinked }
    var r = URLRequest(url: url, timeoutInterval: 30)
    r.httpMethod = method
    r.setValue("Bearer " + l.token, forHTTPHeaderField: "Authorization")
    if let body { r.httpBody = try JSONSerialization.data(withJSONObject: body); r.setValue("application/json", forHTTPHeaderField: "Content-Type") }
    let (data, res) = try await URLSession.shared.data(for: r)
    let code = (res as? HTTPURLResponse)?.statusCode ?? 0
    if code >= 400 {
      let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String ?? ""
      throw ApiError.status(code, msg)
    }
    return data
  }
  static func get<T: Decodable>(_ path: String, as: T.Type) async throws -> T {
    try JSONDecoder().decode(T.self, from: try await request(path))
  }
  static func post(_ path: String, _ body: [String: Any]) async throws -> Data {
    try await request(path, method: "POST", body: body)
  }
}
