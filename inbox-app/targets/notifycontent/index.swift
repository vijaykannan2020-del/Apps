// Quick reply, like WhatsApp: press and hold a message notification (or pull the banner down) and you see the latest
// messages from that chat with the keyboard already open. Type, send, send again — Inbox doesn't open.
// The reply goes straight to your server with the sign-in Inbox saved in the shared keychain.
import Security
import UIKit
import UserNotifications
import UserNotificationsUI

private let keychainGroup = "95A592GEVD.com.vijaykannan.myinbox.shared"
private let lime = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.78, green: 0.95, blue: 0.41, alpha: 1) : UIColor(red: 0.31, green: 0.48, blue: 0, alpha: 1) }
private let mineFill = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.78, green: 0.95, blue: 0.41, alpha: 0.16) : UIColor(red: 0.89, green: 0.94, blue: 0.80, alpha: 1) }

private struct Session { let server: String; let token: String }

private func loadSession() -> Session? {
  let q: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "inbox.reply",
    kSecAttrAccount as String: "session",
    kSecAttrAccessGroup as String: keychainGroup,
    kSecReturnData as String: true,
    kSecMatchLimit as String: kSecMatchLimitOne,
  ]
  var out: CFTypeRef?
  guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data,
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: String],
        let server = json["server"], let token = json["token"] else { return nil }
  return Session(server: server, token: token)
}

/// Inbox's text size setting (1 = normal), saved by the app
private func textScale() -> CGFloat {
  let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "inbox.reply", kSecAttrAccount as String: "scale",
                          kSecAttrAccessGroup as String: keychainGroup, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
  var out: CFTypeRef?
  guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data,
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: String], let v = Double(json["scale"] ?? "") else { return 1 }
  return CGFloat(min(max(v, 0.8), 1.6))
}

private func pathPart(_ s: String) -> String {
  var allowed = CharacterSet.urlPathAllowed
  allowed.remove(charactersIn: "/?#[]@!$&'()*+,;=:")
  return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
}

/// The typing bar that sits on top of the keyboard.
final class ReplyBar: UIView, UITextFieldDelegate {
  let field = UITextField()
  private let sendButton = UIButton(type: .system)
  var onSend: ((String) -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    autoresizingMask = .flexibleHeight
    backgroundColor = .systemBackground
    field.translatesAutoresizingMaskIntoConstraints = false
    field.borderStyle = .none
    field.backgroundColor = .secondarySystemBackground
    field.layer.cornerRadius = 18
    field.font = .systemFont(ofSize: 17)
    field.returnKeyType = .send
    field.delegate = self
    field.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 14, height: 10))
    field.leftViewMode = .always
    sendButton.translatesAutoresizingMaskIntoConstraints = false
    sendButton.setImage(UIImage(systemName: "arrow.up.circle.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 30)), for: .normal)
    sendButton.tintColor = lime
    sendButton.addTarget(self, action: #selector(tapSend), for: .touchUpInside)
    addSubview(field)
    addSubview(sendButton)
    NSLayoutConstraint.activate([
      field.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 10),
      field.topAnchor.constraint(equalTo: topAnchor, constant: 8),
      field.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor, constant: -8),
      field.heightAnchor.constraint(equalToConstant: 38),
      sendButton.leadingAnchor.constraint(equalTo: field.trailingAnchor, constant: 8),
      sendButton.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -10),
      sendButton.centerYAnchor.constraint(equalTo: field.centerYAnchor),
      sendButton.widthAnchor.constraint(equalToConstant: 36),
    ])
  }
  required init?(coder: NSCoder) { fatalError("not used") }
  override var intrinsicContentSize: CGSize { CGSize(width: UIView.noIntrinsicMetric, height: 54) }

  @objc private func tapSend() {
    let text = (field.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    field.text = ""
    onSend?(text)
  }
  func textFieldShouldReturn(_ textField: UITextField) -> Bool { tapSend(); return false }
}

class NotificationViewController: UIViewController, UNNotificationContentExtension {
  private let header = UIStackView()
  private let photo = UIImageView()
  private let nameLabel = UILabel()
  private let appLabel = UILabel()
  private let scroll = UIScrollView()
  private let stack = UIStackView()
  private let bar = ReplyBar(frame: CGRect(x: 0, y: 0, width: 320, height: 54))
  private var room: String?
  private var lastEvent: String?
  private var shownIds = Set<String>()
  private let scale = textScale()
  /// Same as the chat screen: 17pt text, 22pt lines, times your text size
  private var bodyFont: UIFont { .systemFont(ofSize: 17 * scale) }
  private var senderFont: UIFont { .systemFont(ofSize: 13 * scale, weight: .semibold) }
  private var bubbleTexts: [(String, String?)] = []

  override var canBecomeFirstResponder: Bool { true }
  override var inputAccessoryView: UIView? { bar }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    scroll.translatesAutoresizingMaskIntoConstraints = false
    scroll.alwaysBounceVertical = true
    stack.translatesAutoresizingMaskIntoConstraints = false
    stack.axis = .vertical
    stack.spacing = 6
    // Who it's from, like WhatsApp: photo, name, and which app
    photo.translatesAutoresizingMaskIntoConstraints = false
    photo.contentMode = .scaleAspectFill
    photo.clipsToBounds = true
    photo.layer.cornerRadius = 12
    photo.backgroundColor = .tertiarySystemFill
    nameLabel.font = .systemFont(ofSize: 17, weight: .bold)
    nameLabel.textColor = .label
    appLabel.font = .systemFont(ofSize: 13, weight: .medium)
    appLabel.textColor = .secondaryLabel
    let names = UIStackView(arrangedSubviews: [nameLabel, appLabel])
    names.axis = .vertical
    names.spacing = 1
    header.axis = .horizontal
    header.alignment = .center
    header.spacing = 10
    header.addArrangedSubview(photo)
    header.addArrangedSubview(names)
    photo.widthAnchor.constraint(equalToConstant: 40).isActive = true
    photo.heightAnchor.constraint(equalToConstant: 40).isActive = true
    view.addSubview(scroll)
    scroll.addSubview(stack)
    stack.addArrangedSubview(header)
    stack.setCustomSpacing(10, after: header)
    NSLayoutConstraint.activate([
      scroll.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      scroll.topAnchor.constraint(equalTo: view.topAnchor),
      scroll.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor, constant: 12),
      stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor, constant: -12),
      stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 12),
      stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -12),
      stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor, constant: -24),
    ])
    bar.onSend = { [weak self] text in self?.send(text) }
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    // Keyboard up straight away, like WhatsApp
    becomeFirstResponder()
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in self?.bar.field.becomeFirstResponder() }
  }

  func didReceive(_ notification: UNNotification) {
    let content = notification.request.content
    room = (content.userInfo["room_id"] as? String) ?? ((content.userInfo["body"] as? [String: Any])?["room_id"] as? String)
    lastEvent = (content.userInfo["event_id"] as? String) ?? ((content.userInfo["body"] as? [String: Any])?["event_id"] as? String)
    let who = content.userInfo["who"] as? [String: Any]
    let name = (who?["name"] as? String) ?? content.title
    bar.field.placeholder = "Reply to " + (name.split(separator: " ").first.map(String.init) ?? name) + "…"
    let group = who?["group"] as? String
    nameLabel.text = group ?? name
    appLabel.text = (who?["net"] as? String) ?? content.subtitle
    if let url = URL(string: (who?[group != nil ? "group_avatar" : "avatar"] as? String) ?? (who?["avatar"] as? String) ?? "") {
      URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
        guard let data = data, let img = UIImage(data: data) else { return }
        DispatchQueue.main.async { self?.photo.image = img }
      }.resume()
    }

    // This chat's other notifications still on screen = its latest messages, oldest first
    let thread = content.threadIdentifier
    let current = notification
    // This message right away, so the size is right before the keyboard opens; older ones follow below
    shownIds.insert(current.request.identifier)
    let firstSender = (who?["group"] as? String).flatMap { g in (who?["name"] as? String).flatMap { $0 != g ? $0 : nil } }
    addBubble((who?["text"] as? String) ?? content.body, sender: firstSender, mine: false)
    fit()
    UNUserNotificationCenter.current().getDeliveredNotifications { [weak self] delivered in
      var list = thread.isEmpty ? [] : delivered.filter { $0.request.content.threadIdentifier == thread }
      if !list.contains(where: { $0.request.identifier == current.request.identifier }) { list.append(current) }
      list.sort { $0.date < $1.date }
      DispatchQueue.main.async {
        guard let self = self else { return }
        // older messages go above the current one
        var insertAt = 1
        for n in list.suffix(8) where !self.shownIds.contains(n.request.identifier) {
          self.shownIds.insert(n.request.identifier)
          let c = n.request.content
          let w = c.userInfo["who"] as? [String: Any]
          let text = (w?["text"] as? String) ?? c.body
          // sender's name only in real groups
          let sender = (w?["group"] as? String).flatMap { g in (w?["name"] as? String).flatMap { $0 != g ? $0 : nil } }
          self.addBubble(text, sender: sender, mine: false, at: insertAt)
          insertAt += 1
        }
        self.fit()
      }
    }
  }

  // "Mark as read" under the view goes to the app as usual
  func didReceive(_ response: UNNotificationResponse, completionHandler completion: @escaping (UNNotificationContentExtensionResponseOption) -> Void) {
    completion(.dismissAndForwardAction)
  }

  @discardableResult
  private func addBubble(_ text: String, sender: String?, mine: Bool, at index: Int? = nil) -> UILabel {
    let row = UIView()
    let bubble = UIView()
    bubble.translatesAutoresizingMaskIntoConstraints = false
    bubble.backgroundColor = mine ? mineFill : .secondarySystemBackground
    bubble.layer.cornerRadius = 16
    let inner = UIStackView()
    inner.axis = .vertical
    inner.spacing = 2
    inner.translatesAutoresizingMaskIntoConstraints = false
    if let sender = sender {
      let s = UILabel()
      s.text = sender
      s.font = senderFont
      s.textColor = lime
      inner.addArrangedSubview(s)
    }
    let label = UILabel()
    let para = NSMutableParagraphStyle()
    para.minimumLineHeight = 22 * scale
    para.maximumLineHeight = 22 * scale
    label.attributedText = NSAttributedString(string: text, attributes: [.font: bodyFont, .paragraphStyle: para])
    label.numberOfLines = 0
    label.textColor = .label
    inner.addArrangedSubview(label)
    let meta = UILabel()
    meta.font = .systemFont(ofSize: 12)
    meta.textColor = .secondaryLabel
    meta.isHidden = !mine
    inner.addArrangedSubview(meta)
    bubble.addSubview(inner)
    row.addSubview(bubble)
    NSLayoutConstraint.activate([
      inner.leadingAnchor.constraint(equalTo: bubble.leadingAnchor, constant: 12),
      inner.trailingAnchor.constraint(equalTo: bubble.trailingAnchor, constant: -12),
      inner.topAnchor.constraint(equalTo: bubble.topAnchor, constant: 8),
      inner.bottomAnchor.constraint(equalTo: bubble.bottomAnchor, constant: -8),
      bubble.topAnchor.constraint(equalTo: row.topAnchor),
      bubble.bottomAnchor.constraint(equalTo: row.bottomAnchor),
      bubble.widthAnchor.constraint(lessThanOrEqualTo: row.widthAnchor, multiplier: 0.8),
      mine ? bubble.trailingAnchor.constraint(equalTo: row.trailingAnchor) : bubble.leadingAnchor.constraint(equalTo: row.leadingAnchor),
    ])
    if let i = index, i < stack.arrangedSubviews.count { stack.insertArrangedSubview(row, at: i) } else { stack.addArrangedSubview(row) }
    bubbleTexts.append((text, sender))
    return meta
  }

  private func fit() {
    // Measure the real laid-out height (header + bubbles) so nothing is cut off
    // Worked out from the text itself (layout isn't ready yet when this runs), so every line is shown
    let width = max(view.bounds.width, 300)
    let textWidth = (width - 24) * 0.8 - 24
    var h: CGFloat = 12 + 40 + 10 + 12
    for (text, sender) in bubbleTexts {
      let lines = ceil((text as NSString).boundingRect(with: CGSize(width: textWidth, height: .greatestFiniteMagnitude), options: [.usesLineFragmentOrigin, .usesFontLeading],
                                                       attributes: [.font: bodyFont], context: nil).height / bodyFont.lineHeight)
      h += max(lines, 1) * 22 * scale + 16 + 6
      if sender != nil { h += senderFont.lineHeight + 2 }
    }
    h += CGFloat(bubbleTexts.count > 0 ? 18 : 0)  // room for "Sent ✓" under your own replies
    view.layoutIfNeeded()
    preferredContentSize = CGSize(width: width, height: min(max(h, 150), 420))
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      let bottom = self.scroll.contentSize.height - self.scroll.bounds.height
      if bottom > 0 { self.scroll.setContentOffset(CGPoint(x: 0, y: bottom), animated: true) }
    }
  }

  private func send(_ text: String) {
    let meta = addBubble(text, sender: nil, mine: true)
    meta.text = "Sending…"
    fit()
    guard let room = room, let s = loadSession() else { meta.text = "Not sent — open Inbox once, then try again"; return }
    let txn = "nc\(Int(Date().timeIntervalSince1970 * 1000))"
    call(s, "/_matrix/client/v3/rooms/\(pathPart(room))/send/m.room.message/\(txn)", "PUT", ["msgtype": "m.text", "body": text]) { ok in
      meta.text = ok ? "Sent ✓" : "Not sent — check your connection"
      meta.textColor = ok ? .secondaryLabel : .systemRed
    }
    if let ev = lastEvent {
      call(s, "/_matrix/client/v3/rooms/\(pathPart(room))/read_markers", "POST", ["m.fully_read": ev, "m.read": ev]) { _ in }
    }
  }

  private func call(_ s: Session, _ path: String, _ method: String, _ body: [String: Any], done: @escaping (Bool) -> Void) {
    guard let url = URL(string: s.server + path) else { done(false); return }
    var req = URLRequest(url: url, timeoutInterval: 20)
    req.httpMethod = method
    req.setValue("Bearer " + s.token, forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = try? JSONSerialization.data(withJSONObject: body)
    URLSession.shared.dataTask(with: req) { _, resp, err in
      let ok = err == nil && ((resp as? HTTPURLResponse)?.statusCode ?? 0) == 200
      DispatchQueue.main.async { done(ok) }
    }.resume()
  }
}
