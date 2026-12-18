// Inbox on Apple Watch. Swipe up/down between three pages: Today (just today), Record, Chats.
import SwiftUI
import WatchKit

private let red = Color(red: 1, green: 0.30, blue: 0.30)

@main
struct InboxWatchApp: App {
  @StateObject private var link = InboxLink.shared
  @StateObject private var recorder = Recorder.shared
  @State private var page = 1

  var body: some Scene {
    WindowGroup {
      Group {
        if link.ready {
          TabView(selection: $page) {
            TodayView().tag(0)
            RecordView().tag(1)
            ChatsView().tag(2)
          }
          .tabViewStyle(.verticalPage)
        } else {
          ConnectView()
        }
      }
      .environmentObject(link)
      .environmentObject(recorder)
      .onAppear { recorder.sendWaiting() }
      .onOpenURL { url in if url.host == "record" { recorder.toggle() } } // watch-face Record button
      .onChange(of: recorder.recording) { _, on in if on { page = 1 } }
    }
  }
}

// MARK: Connect (type the code in Inbox › Recordings › Watch)

struct PairReply: Decodable { let pair: String?; let code: String?; let key: String?; let waiting: Bool? }

struct ConnectView: View {
  @State private var code = ""
  @State private var note = "Getting a code…"

  var body: some View {
    VStack(spacing: 6) {
      Text("Connect to Inbox").font(.footnote).foregroundStyle(.secondary)
      if code.count == 6 {
        Text(String(code.prefix(3)) + " " + String(code.suffix(3))).font(.system(size: 34, weight: .semibold, design: .rounded)).monospacedDigit()
        Text("On your iPhone: Inbox › Recordings › Watch, type this code").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
      } else {
        Text(note).font(.footnote).multilineTextAlignment(.center)
      }
    }
    .padding(.horizontal, 8)
    .task { await run() }
  }

  func call(_ path: String, post: Bool) async -> PairReply? {
    guard let url = URL(string: InboxLink.defaultServer + "/assistant/api" + path) else { return nil }
    var r = URLRequest(url: url, timeoutInterval: 20); r.httpMethod = post ? "POST" : "GET"
    guard let got = try? await URLSession.shared.data(for: r) else { return nil }
    let (d, res) = got
    if (res as? HTTPURLResponse)?.statusCode == 404 { return PairReply(pair: nil, code: nil, key: nil, waiting: false) }
    return try? JSONDecoder().decode(PairReply.self, from: d)
  }

  func run() async {
    var pair = ""
    while !Task.isCancelled && !InboxLink.shared.ready {
      if pair.isEmpty {
        guard let p = await call("/desk/pair?kind=apple", post: true), let id = p.pair, let c = p.code else {
          note = "No internet. Trying again…"; try? await Task.sleep(for: .seconds(5)); continue
        }
        pair = id; code = c
      }
      try? await Task.sleep(for: .seconds(3))
      guard let s = await call("/desk/pair?pair=" + pair, post: false) else { continue }
      if let k = s.key { InboxLink.shared.save(server: InboxLink.defaultServer, token: k); WKHaptic.success(); return }
      if s.waiting != true { pair = ""; code = "" } // expired: new code
    }
  }
}

// MARK: Record

struct RecordView: View {
  @EnvironmentObject var recorder: Recorder
  @EnvironmentObject var link: InboxLink

  var body: some View {
    VStack(spacing: 8) {
      if recorder.recording {
        TimelineView(.periodic(from: .now, by: 0.25)) { ctx in
          let s = max(0, Int(ctx.date.timeIntervalSince(recorder.started)))
          ZStack {
            Circle().stroke(Color.white.opacity(0.12), lineWidth: 5)
            Circle().trim(from: 0, to: CGFloat(ctx.date.timeIntervalSince(recorder.started).truncatingRemainder(dividingBy: 60) / 60))
              .stroke(red, style: StrokeStyle(lineWidth: 5, lineCap: .round)).rotationEffect(.degrees(-90))
            Text(s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%02d:%02d", s / 60, s % 60))
              .font(.system(size: 30, weight: .light, design: .rounded)).monospacedDigit()
          }
          .frame(width: 110, height: 110)
        }
        Button { recorder.toggle() } label: {
          RoundedRectangle(cornerRadius: 5).fill(red).frame(width: 20, height: 20)
            .frame(width: 52, height: 52).background(Circle().fill(red.opacity(0.2)))
        }
        .buttonStyle(.plain).accessibilityLabel("Stop recording")
      } else {
        Button { recorder.toggle() } label: {
          Circle().fill(red).frame(width: 92, height: 92)
            .overlay(Image(systemName: "mic.fill").font(.system(size: 30)).foregroundStyle(.white))
            .background(Circle().fill(red.opacity(0.18)).frame(width: 112, height: 112))
        }
        .buttonStyle(.plain).accessibilityLabel("Start recording")
        Text("Tap to record").font(.footnote)
      }
      if !recorder.status.isEmpty { Text(recorder.status).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center) }
      else if !link.ready { Text("Open Inbox on your iPhone once to connect").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center) }
    }
    .padding(.horizontal, 6)
  }
}

// MARK: Today

struct TodayItem: Decodable, Identifiable, Hashable {
  let id: String; let title: String; let area: String; let at: Double; let allDay: Bool; let late: Bool; let notes: String; let from: String
  var time: String { allDay ? "Today" : Date(timeIntervalSince1970: at / 1000).formatted(date: .omitted, time: .shortened) }
}
struct TodayReply: Decodable { let count: Int; let items: [TodayItem] }

func areaColor(_ a: String) -> Color {
  switch a {
  case "work": return Color(red: 0.36, green: 0.55, blue: 1)
  case "family", "kids": return Color(red: 0.85, green: 0.35, blue: 0.62)
  case "money", "bills": return Color(red: 0.95, green: 0.72, blue: 0.29)
  case "health": return Color(red: 0.2, green: 0.78, blue: 0.48)
  default: return Color.gray
  }
}

struct TodayView: View {
  @EnvironmentObject var link: InboxLink
  @State private var items: [TodayItem] = []
  @State private var error = ""
  @State private var loaded = false

  var body: some View {
    NavigationStack {
      List {
        Section {
          VStack(alignment: .leading, spacing: 2) {
            Text("\(items.count)").font(.system(size: 40, weight: .bold, design: .rounded))
            Text(items.count == 1 ? "thing to close today" : "things to close today").font(.footnote).foregroundStyle(.secondary)
          }
          .listRowBackground(Color.clear)
        }
        if !error.isEmpty { Text(error).font(.footnote).foregroundStyle(.secondary) }
        ForEach(items) { t in
          NavigationLink(value: t) {
            HStack(spacing: 8) {
              RoundedRectangle(cornerRadius: 2).fill(areaColor(t.area)).frame(width: 4)
              VStack(alignment: .leading, spacing: 2) {
                Text(t.time).font(.caption2).foregroundStyle(t.late ? red : .secondary)
                Text(t.title).font(.footnote.weight(.semibold)).lineLimit(3)
              }
            }
          }
        }
        if loaded && items.isEmpty && error.isEmpty { Text("Nothing left for today 🎉").font(.footnote).foregroundStyle(.secondary) }
      }
      .navigationTitle("Today")
      .navigationDestination(for: TodayItem.self) { t in TaskView(t: t) { await load() } }
      .task(id: link.token) { await load() }
      .refreshable { await load() }
    }
  }

  func load() async {
    do { let r = try await Api.get("/assistant/api/watch/today", as: TodayReply.self); items = r.items; error = "" }
    catch { self.error = error.localizedDescription }
    loaded = true
  }
}

struct TaskView: View {
  let t: TodayItem
  let changed: () async -> Void
  @Environment(\.dismiss) private var dismiss
  @State private var busy = false
  @State private var error = ""

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        Text(t.time).font(.caption).foregroundStyle(t.late ? red : .secondary)
        Text(t.title).font(.headline)
        if !t.notes.isEmpty { Text(t.notes).font(.footnote).foregroundStyle(.secondary) }
        if !t.from.isEmpty { Text(t.from).font(.caption2).foregroundStyle(.secondary) }
        Button { act(["status": "done"]) } label: { Label("Done", systemImage: "checkmark") }.tint(.green).disabled(busy)
        Button { act(["later": tomorrowMs()]) } label: { Label("Tomorrow", systemImage: "arrow.right") }.disabled(busy)
        if !error.isEmpty { Text(error).font(.caption2).foregroundStyle(red) }
      }
    }
    .navigationTitle("Today")
  }

  /// Milliseconds from now until 9 AM tomorrow.
  func tomorrowMs() -> Int {
    let cal = Calendar.current
    let nine = cal.date(bySettingHour: 9, minute: 0, second: 0, of: cal.date(byAdding: .day, value: 1, to: Date())!)!
    return Int(nine.timeIntervalSinceNow * 1000)
  }

  func act(_ patch: [String: Any]) {
    busy = true
    Task {
      do {
        var b = patch; b["id"] = t.id
        _ = try await Api.post("/assistant/api/task/set", b)
        WKHaptic.success()
        await changed(); dismiss()
      } catch { self.error = error.localizedDescription }
      busy = false
    }
  }
}

// MARK: Chats

struct ChatRow: Decodable, Identifiable, Hashable { let id: String; let name: String; let last: String; let at: Double; let unread: Int }
struct ChatsReply: Decodable { let chats: [ChatRow] }
struct Message: Decodable, Identifiable { let id: String; let me: Bool; let who: String; let text: String; let at: Double }
struct MessagesReply: Decodable { let messages: [Message] }
struct RepliesReply: Decodable { let replies: [String] }

struct ChatsView: View {
  @EnvironmentObject var link: InboxLink
  @State private var chats: [ChatRow] = []
  @State private var error = ""

  var body: some View {
    NavigationStack {
      List {
        if !error.isEmpty { Text(error).font(.footnote).foregroundStyle(.secondary) }
        ForEach(chats) { c in
          NavigationLink(value: c) {
            VStack(alignment: .leading, spacing: 2) {
              HStack {
                Text(c.name).font(.footnote.weight(c.unread > 0 ? .bold : .semibold)).lineLimit(1)
                Spacer()
                if c.unread > 0 { Text("\(c.unread)").font(.caption2.bold()).padding(.horizontal, 6).background(Capsule().fill(red)) }
              }
              Text(c.last).font(.caption2).foregroundStyle(.secondary).lineLimit(2)
            }
          }
        }
      }
      .navigationTitle("Chats")
      .navigationDestination(for: ChatRow.self) { c in ChatView(chat: c) }
      .task(id: link.token) { await load() }
      .refreshable { await load() }
    }
  }

  func load() async {
    do { chats = try await Api.get("/assistant/api/watch/chats", as: ChatsReply.self).chats; error = "" }
    catch { self.error = error.localizedDescription }
  }
}

struct ChatView: View {
  let chat: ChatRow
  @State private var messages: [Message] = []
  @State private var replies: [String] = []
  @State private var draft = ""
  @State private var sending = false
  @State private var error = ""
  private let quick = ["👍", "On my way", "Call you in 10 min", "Okay"]

  var body: some View {
    ScrollViewReader { proxy in
      ScrollView {
        VStack(alignment: .leading, spacing: 6) {
          ForEach(messages) { m in
            VStack(alignment: m.me ? .trailing : .leading, spacing: 1) {
              if !m.me { Text(m.who).font(.system(size: 11)).foregroundStyle(.secondary) }
              Text(m.text).font(.footnote).padding(.horizontal, 9).padding(.vertical, 6)
                .background(RoundedRectangle(cornerRadius: 12).fill(m.me ? red.opacity(0.85) : Color.white.opacity(0.14)))
            }
            .frame(maxWidth: .infinity, alignment: m.me ? .trailing : .leading)
          }
          if !error.isEmpty { Text(error).font(.caption2).foregroundStyle(red) }
          TextFieldLink(prompt: Text("Say or write a reply")) { Label("Reply", systemImage: "mic.fill").frame(maxWidth: .infinity) } onSubmit: { send($0) }
            .disabled(sending)
          ForEach(replies + quick, id: \.self) { r in
            Button(r) { send(r) }.font(.footnote).disabled(sending)
          }
          Color.clear.frame(height: 1).id("end")
        }
      }
      .onChange(of: messages.count) { _, _ in proxy.scrollTo("end", anchor: .bottom) }
    }
    .navigationTitle(chat.name)
    .task { await load(); await loadReplies() }
  }

  func load() async {
    do { messages = try await Api.get("/assistant/api/watch/chat?id=" + (chat.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""), as: MessagesReply.self).messages; error = "" }
    catch { self.error = error.localizedDescription }
  }

  func loadReplies() async {
    if let d = try? await Api.post("/assistant/api/watch/replies", ["id": chat.id]), let r = try? JSONDecoder().decode(RepliesReply.self, from: d) { replies = r.replies }
  }

  func send(_ text: String) {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines); guard !t.isEmpty else { return }
    sending = true
    Task {
      do { _ = try await Api.post("/assistant/api/watch/send", ["id": chat.id, "text": t]); WKHaptic.success(); replies = []; await load() }
      catch { self.error = error.localizedDescription }
      sending = false
    }
  }
}

enum WKHaptic { static func success() { WKInterfaceDevice.current().play(.success) } }
