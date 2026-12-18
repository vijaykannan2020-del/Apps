// Records on the watch (keeps going with your wrist down) and sends it to Inbox, where it becomes a summary.
import AVFoundation
import Foundation
import WatchKit

final class Recorder: NSObject, ObservableObject {
  static let shared = Recorder()
  @Published private(set) var recording = false
  @Published private(set) var started = Date()
  @Published var status = ""
  private var rec: AVAudioRecorder?
  private var file: URL?

  private var waitingDir: URL {
    let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("waiting", isDirectory: true)
    try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
    return d
  }

  @MainActor func toggle() { recording ? stop() : start() }

  @MainActor func start() {
    guard !recording else { return }
    AVAudioApplication.requestRecordPermission { ok in
      DispatchQueue.main.async {
        guard ok else { self.status = "Allow the microphone in Settings › Privacy"; return }
        self.begin()
      }
    }
  }

  @MainActor private func begin() {
    do {
      let s = AVAudioSession.sharedInstance()
      try s.setCategory(.record, mode: .default)
      try s.setActive(true)
      let now = Date()
      let url = waitingDir.appendingPathComponent("rec_\(Int(now.timeIntervalSince1970 * 1000)).m4a.part")
      let r = try AVAudioRecorder(url: url, settings: [
        AVFormatIDKey: Int(kAudioFormatMPEG4AAC), AVSampleRateKey: 16000, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 48000,
      ])
      guard r.record() else { status = "The microphone is busy"; return }
      rec = r; file = url; started = now; recording = true; status = ""
      WKInterfaceDevice.current().play(.start)
    } catch {
      status = "Could not start: \(error.localizedDescription)"
    }
  }

  @MainActor func stop() {
    guard recording, let r = rec, let url = file else { return }
    let ms = Int(Date().timeIntervalSince(started) * 1000)
    r.stop(); rec = nil; recording = false
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    WKInterfaceDevice.current().play(.stop)
    let done = url.deletingLastPathComponent().appendingPathComponent(url.lastPathComponent.replacingOccurrences(of: ".m4a.part", with: "_\(ms).m4a"))
    try? FileManager.default.moveItem(at: url, to: done)
    sendWaiting()
  }

  /** Send every finished recording; one only leaves the watch once the server has it. */
  func sendWaiting() {
    Task { @MainActor in
      let files = ((try? FileManager.default.contentsOfDirectory(at: waitingDir, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "m4a" }
      guard !files.isEmpty else { return }
      guard InboxLink.shared.ready, let up = URL(string: InboxLink.shared.server + "/assistant/api/desk/upload") else { status = "Open Inbox on your iPhone to connect"; return }
      status = "Sending…"
      for f in files {
        let parts = f.deletingPathExtension().lastPathComponent.split(separator: "_")
        var r = URLRequest(url: up, timeoutInterval: 600)
        r.httpMethod = "POST"
        r.setValue("Bearer " + InboxLink.shared.token, forHTTPHeaderField: "Authorization")
        r.setValue("audio/mp4", forHTTPHeaderField: "Content-Type")
        if parts.count > 1 { r.setValue(String(parts[1]), forHTTPHeaderField: "X-Started-At") }
        if parts.count > 2 { r.setValue(String(parts[2]), forHTTPHeaderField: "X-Duration-Ms") }
        do {
          let (_, res) = try await URLSession.shared.upload(for: r, fromFile: f)
          let code = (res as? HTTPURLResponse)?.statusCode ?? 0
          if code == 200 || code == 400 { try? FileManager.default.removeItem(at: f) } // 400: empty, nothing to keep
          else { status = "Will send later (\(code))"; return }
        } catch { status = "Will send when online"; return }
      }
      status = "Sent ✓ · summary in Inbox"
    }
  }
}
