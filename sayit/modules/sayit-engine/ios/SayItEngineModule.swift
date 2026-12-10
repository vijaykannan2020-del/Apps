import ExpoModulesCore
import AVFoundation
import FluidAudio
import WhisperKit

/// Mic recording + on-device Parakeet speech-to-text, exposed to JavaScript.
public class SayItEngineModule: Module {
  private let engine = SpeechEngine.shared
  private var observer: NSObjectProtocol?
  private var bgObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    let engine = self.engine

    Name("SayItEngine")
    Events("onToggle", "onBackground")

    AsyncFunction("requestPermission") { () async -> Bool in
      await SpeechEngine.requestPermission()
    }

    // Downloads Parakeet the first time (~450 MB), then loads it from disk.
    AsyncFunction("prepare") { () async throws -> Bool in
      try await engine.prepare()
      return true
    }

    // "en" = Parakeet (English, fastest) · "ta" = Whisper in Tamil · "auto" = Whisper detects the language.
    Function("getLanguage") { () -> String in SpeechEngine.language }
    Function("setLanguage") { (lang: String) in SpeechEngine.language = lang }
    // 0...1 while a Whisper model downloads the first time; -1 when not downloading.
    Function("downloadProgress") { () -> Double in engine.downloadProgress }

    Function("start") { () throws in
      try engine.startRecording()
    }

    Function("level") { () -> Double in
      engine.level()
    }

    AsyncFunction("stopAndTranscribe") { () async throws -> String in
      try await engine.stopAndTranscribe()
    }

    Function("cancel") {
      engine.cancel()
    }

    // Background dictation (shortcut / Back Tap without opening the app) lives in the app target
    // (DictateIntent.swift); it talks to this module through UserDefaults + notifications.
    Function("isBackgroundRecording") { () -> Bool in
      UserDefaults.standard.bool(forKey: "sayit.bg.recording")
    }

    Function("stopBackground") {
      NotificationCenter.default.post(name: Notification.Name("SayItStop"), object: nil)
    }

    Function("setAutoStop") { (on: Bool) in
      UserDefaults.standard.set(on, forKey: "sayit.autoStop")
    }

    // Dictations finished in the background, oldest first; cleared once read.
    Function("takeClips") { () -> [[String: Any]] in
      let d = UserDefaults.standard
      let list = d.array(forKey: "sayit.bg.clips") as? [[String: Any]] ?? []
      d.removeObject(forKey: "sayit.bg.clips")
      return list
    }

    // The "Dictate with SayIt" shortcut leaves a flag; whoever reads it first acts on it.
    Function("consumePending") { () -> Bool in
      PendingToggle.consume()
    }

    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(
        forName: Notification.Name("SayItToggle"), object: nil, queue: .main
      ) { [weak self] _ in
        if PendingToggle.consume() { self?.sendEvent("onToggle", [:]) }
      }
      self.bgObserver = NotificationCenter.default.addObserver(
        forName: Notification.Name("SayItBackground"), object: nil, queue: .main
      ) { [weak self] note in
        let info = note.userInfo ?? [:]
        self?.sendEvent("onBackground", ["phase": info["phase"] as? String ?? "", "text": info["text"] as? String ?? ""])
      }
    }

    OnStopObserving {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      if let bg = self.bgObserver { NotificationCenter.default.removeObserver(bg) }
      self.observer = nil
      self.bgObserver = nil
    }
  }
}

enum PendingToggle {
  static let key = "sayit.pendingToggle"
  private static let lock = NSLock()

  /// True if the shortcut ran in the last 30 seconds and nobody has handled it yet.
  static func consume() -> Bool {
    lock.lock(); defer { lock.unlock() }
    let d = UserDefaults.standard
    let t = d.double(forKey: key)
    guard t > 0 else { return false }
    d.removeObject(forKey: key)
    return Date().timeIntervalSince1970 - t < 30
  }
}

/// One engine per app, shared by the in-app mic button and background dictation (DictateIntent.swift).
public final class SpeechEngine: @unchecked Sendable {
  public static let shared = SpeechEngine()
  private init() {}

  private let lock = NSLock()
  private var recorder: AVAudioRecorder?
  private var fileURL: URL?
  private var manager: AsrManager?
  private var decoderLayers = 2
  private var loading: Task<Void, Error>?
  private var whisper: WhisperKit?
  private var whisperLoading: Task<WhisperKit, Error>?
  private var progress: Double = -1

  /// Whisper large-v3 (compressed, ~630 MB) — handles Tamil, like Handy's Whisper models.
  static let whisperModel = "openai_whisper-large-v3-v20240930_turbo_632MB"

  public static var language: String {
    get { UserDefaults.standard.string(forKey: "sayit.language") ?? "en" }
    set { UserDefaults.standard.set(newValue, forKey: "sayit.language") }
  }
  static var usesWhisper: Bool { language != "en" }

  public var downloadProgress: Double { lock.withLock { progress } }

  public static func requestPermission() async -> Bool {
    await withCheckedContinuation { cont in
      AVAudioApplication.requestRecordPermission { cont.resume(returning: $0) }
    }
  }

  public func prepare() async throws {
    if Self.usesWhisper { _ = try await prepareWhisper(); return }
    if lock.withLock({ manager != nil }) { return }
    let task: Task<Void, Error> = lock.withLock {
      if let loading { return loading }
      let t = Task<Void, Error>.detached(priority: .userInitiated) {
        // Parakeet TDT v2: English, highest accuracy.
        let models = try await AsrModels.downloadAndLoad(version: .v2)
        let mgr = AsrManager(config: .default)
        try await mgr.loadModels(models)
        self.lock.withLock {
          self.decoderLayers = models.version.decoderLayers
          self.manager = mgr
          // Free Whisper's memory while English (Parakeet) is in use.
          self.whisper = nil
          self.whisperLoading = nil
        }
      }
      loading = t
      return t
    }
    do { try await task.value } catch {
      lock.withLock { loading = nil }
      throw error
    }
  }

  /// Downloads Whisper the first time (with progress), then loads it from disk.
  private func prepareWhisper() async throws -> WhisperKit {
    if let w = lock.withLock({ whisper }) { return w }
    let task: Task<WhisperKit, Error> = lock.withLock {
      if let whisperLoading { return whisperLoading }
      let t = Task<WhisperKit, Error>.detached(priority: .userInitiated) {
        let folder = try await WhisperKit.download(variant: SpeechEngine.whisperModel) { p in
          self.lock.withLock { self.progress = p.fractionCompleted }
        }
        self.lock.withLock { self.progress = -1 }
        let config = WhisperKitConfig(modelFolder: folder.path, verbose: false, logLevel: .error, prewarm: true, load: true, download: false)
        let w = try await WhisperKit(config)
        // Free Parakeet's memory while Whisper is in use.
        self.lock.withLock { self.whisper = w; self.manager = nil; self.loading = nil }
        return w
      }
      whisperLoading = t
      return t
    }
    do { return try await task.value } catch {
      lock.withLock { whisperLoading = nil; progress = -1 }
      throw error
    }
  }

  public var isRecording: Bool { lock.withLock { recorder != nil } }

  public func startRecording() throws {
    if isRecording {
      throw NSError(domain: "SayIt", code: 2, userInfo: [NSLocalizedDescriptionKey: "SayIt is already listening."])
    }
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .spokenAudio, options: [.defaultToSpeaker, .mixWithOthers])
    try session.setActive(true)

    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("sayit-\(UUID().uuidString).wav")
    let settings: [String: Any] = [
      AVFormatIDKey: Int(kAudioFormatLinearPCM),
      AVSampleRateKey: 16_000,
      AVNumberOfChannelsKey: 1,
      AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false,
    ]
    let rec = try AVAudioRecorder(url: url, settings: settings)
    rec.isMeteringEnabled = true
    guard rec.record() else {
      throw NSError(domain: "SayIt", code: 1, userInfo: [NSLocalizedDescriptionKey: "Could not start the microphone."])
    }
    lock.withLock { recorder = rec; fileURL = url }
  }

  /// 0...1 loudness for the waveform and pause detection.
  public func level() -> Double {
    guard let rec = lock.withLock({ recorder }) else { return 0 }
    rec.updateMeters()
    let db = Double(rec.averagePower(forChannel: 0))   // -160...0 dB
    return max(0, min(1, (db + 50) / 50))
  }

  public func stopAndTranscribe() async throws -> String {
    let (rec, url) = lock.withLock { () -> (AVAudioRecorder?, URL?) in
      defer { recorder = nil; fileURL = nil }
      return (recorder, fileURL)
    }
    rec?.stop()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    guard let url else { return "" }
    defer { try? FileManager.default.removeItem(at: url) }

    if Self.usesWhisper {
      let w = try await prepareWhisper()
      let lang = Self.language
      let options = DecodingOptions(
        task: .transcribe,
        language: lang == "auto" ? nil : lang,
        temperatureFallbackCount: 3,
        usePrefillPrompt: lang != "auto",
        detectLanguage: lang == "auto",
        skipSpecialTokens: true,
        withoutTimestamps: true,
        chunkingStrategy: .vad
      )
      let results = try await w.transcribe(audioPath: url.path, decodeOptions: options)
      return results.map(\.text).joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    try await prepare()
    guard let pair = lock.withLock({ manager.map { ($0, decoderLayers) } }) else { return "" }
    let (mgr, layers) = pair
    var state = TdtDecoderState.make(decoderLayers: layers)
    let result = try await mgr.transcribe(url, decoderState: &state)
    return result.text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  public func cancel() {
    let (rec, url) = lock.withLock { () -> (AVAudioRecorder?, URL?) in
      defer { recorder = nil; fileURL = nil }
      return (recorder, fileURL)
    }
    rec?.stop()
    if let url { try? FileManager.default.removeItem(at: url) }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
