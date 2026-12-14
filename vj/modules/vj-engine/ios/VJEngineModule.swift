import ExpoModulesCore
import AVFoundation
import Speech

/// Ears, voice and eyes, exposed to JavaScript (eyes are in Eyes.swift).
/// Ears: the mic (the glasses' mic when they are connected over Bluetooth) is heard all the time by Apple's
/// on-device speech recognition. Nothing is sent anywhere until a wake phrase ("Hey Claude") is heard;
/// then the words that follow, up to a pause, are handed to JavaScript as one request.
/// Voice: replies are read aloud with the iPhone's own voice (it plays in the glasses' speakers).
public class VJEngineModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VJEngine")
    Events("onState", "onPartial", "onUtterance", "onSpeakDone")

    OnCreate {
      Ears.shared.emit = { [weak self] name, body in self?.sendEvent(name, body) }
      Task { @MainActor in
        Eyes.shared.configure()
        Eyes.shared.onLaunch = { Ears.shared.listenNow() }
        Eyes.shared.startVoiceLaunch()
      }
    }

    // ----- eyes (glasses camera, Meta Device Access Toolkit) -----
    AsyncFunction("glassesStatus") { () async -> String in
      await Eyes.shared.status
    }
    // Opens the Meta AI app to connect VJ to the glasses.
    AsyncFunction("connectGlasses") { () async throws in
      try await Eyes.shared.connect()
    }
    AsyncFunction("handleUrl") { (url: String) async in
      if let u = URL(string: url) { await Eyes.shared.handle(u) }
    }
    // One photo from the glasses as a data: URL (JPEG).
    AsyncFunction("takePhoto") { () async throws -> String in
      let data = try await Eyes.shared.takePhoto()
      return "data:image/jpeg;base64," + data.base64EncodedString()
    }

    AsyncFunction("requestPermission") { () async -> Bool in
      await Ears.requestPermission()
    }
    // Starts listening for any of the wake phrases (lower case). Throws if the mic can't start.
    Function("start") { (wakeWords: [String]) throws in
      try Ears.onMain { try Ears.shared.start(wakeWords) }
    }
    Function("stop") { Ears.onMain { Ears.shared.stop() } }
    // Take the next sentence without a wake phrase (tap-to-talk, or a follow-up question).
    Function("listenNow") { Ears.onMain { Ears.shared.listenNow() } }
    Function("speak") { (text: String) in Ears.onMain { Ears.shared.speak(text) } }
    Function("stopSpeaking") { Ears.onMain { Ears.shared.stopSpeaking() } }
    Function("isRunning") { () -> Bool in Ears.shared.mode != .off }
    // Name of the mic in use right now, e.g. the glasses' name or "iPhone Microphone".
    Function("micName") { () -> String in
      AVAudioSession.sharedInstance().currentRoute.inputs.first?.portName ?? ""
    }
  }
}

final class Ears: NSObject, AVSpeechSynthesizerDelegate {
  static let shared = Ears()
  enum Mode { case off, waiting, capturing, speaking }

  var emit: ((String, [String: Any]) -> Void)?
  private(set) var mode: Mode = .off

  private let engine = AVAudioEngine()
  private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
  private let synth = AVSpeechSynthesizer()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var generation = 0
  private var wakeWords: [String] = []
  private var needsWake = true        // false while taking a sentence without a wake phrase
  private var heard = ""
  private var lastChange = Date()
  private var captureBegan = Date()
  private var taskBegan = Date()
  private var timer: Timer?
  private var tapped = false
  private var observing = false
  private var current: AVSpeechUtterance?

  static func onMain<T>(_ work: () throws -> T) rethrows -> T {
    if Thread.isMainThread { return try work() }
    return try DispatchQueue.main.sync(execute: work)
  }

  static func requestPermission() async -> Bool {
    let speech = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
      SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) }
    }
    let mic = await AVAudioApplication.requestRecordPermission()
    return speech && mic
  }

  // MARK: start / stop

  func start(_ words: [String]) throws {
    wakeWords = words.map { $0.lowercased() }.filter { !$0.isEmpty }
    synth.delegate = self
    try startAudio()
    observe()
    mode = .waiting
    needsWake = true
    startTask()
    timer?.invalidate()
    timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() }
    state("listening")
  }

  func stop() {
    mode = .off
    timer?.invalidate(); timer = nil
    endTask()
    synth.stopSpeaking(at: .immediate)
    stopAudio()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    state("off")
  }

  func listenNow() {
    guard mode != .off else { return }
    if mode == .speaking { synth.stopSpeaking(at: .immediate) }
    beginCapture(wake: false)
    startTask()
  }

  // MARK: audio

  private func startAudio() throws {
    let s = AVAudioSession.sharedInstance()
    // rawValue 0x4 = allow Bluetooth hands-free mics (named allowBluetooth / allowBluetoothHFP depending on the SDK)
    let bluetooth = AVAudioSession.CategoryOptions(rawValue: 0x4)
    try s.setCategory(.playAndRecord, mode: .default, options: [bluetooth, .defaultToSpeaker])
    try s.setActive(true)
    stopAudio()
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw NSError(domain: "VJ", code: 1, userInfo: [NSLocalizedDescriptionKey: "The microphone is not available right now."])
    }
    input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
      self?.request?.append(buffer)
    }
    tapped = true
    engine.prepare()
    try engine.start()
  }

  private func stopAudio() {
    if tapped { engine.inputNode.removeTap(onBus: 0); tapped = false }
    if engine.isRunning { engine.stop() }
  }

  /// The mic changed (glasses connected or taken off, a call ended): start the mic and the recogniser again.
  private func restartAudio() {
    guard mode != .off else { return }
    endTask()
    do { try startAudio() } catch {
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.restartAudio() }
      return
    }
    if mode != .speaking { mode = .waiting; needsWake = true; startTask(); state("listening") }
  }

  private func observe() {
    guard !observing else { return }
    observing = true
    let nc = NotificationCenter.default
    nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in self?.restartAudio() }
    nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
      let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt ?? 0
      if AVAudioSession.InterruptionType(rawValue: raw) == .ended { self?.restartAudio() }
    }
    nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in self?.restartAudio() }
  }

  // MARK: speech-to-text

  private func endTask() {
    generation += 1
    request?.endAudio(); request = nil
    task?.cancel(); task = nil
  }

  private func startTask() {
    endTask()
    guard let recognizer, recognizer.isAvailable else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
        guard let self, self.mode == .waiting || self.mode == .capturing, self.task == nil else { return }
        self.startTask()
      }
      return
    }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.shouldReportPartialResults = true
    if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
    req.addsPunctuation = true
    request = req
    taskBegan = Date()
    let gen = generation
    task = recognizer.recognitionTask(with: req) { [weak self] result, error in
      let text = result?.bestTranscription.formattedString
      let ended = error != nil || (result?.isFinal ?? false)
      DispatchQueue.main.async {
        guard let self, gen == self.generation else { return }
        if let text { self.onText(text) }
        if ended { self.onTaskEnded() }
      }
    }
  }

  private func onText(_ text: String) {
    switch mode {
    case .waiting:
      guard let after = Ears.afterWake(text, wakeWords) else { return }
      beginCapture(wake: true)
      update(after)
    case .capturing:
      if needsWake { update(Ears.afterWake(text, wakeWords) ?? "") } else { update(text) }
    default: break
    }
  }

  private func beginCapture(wake: Bool) {
    mode = .capturing
    needsWake = wake
    heard = ""
    captureBegan = Date(); lastChange = Date()
    state("wake")
  }

  private func update(_ text: String) {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard t != heard else { return }
    heard = t
    lastChange = Date()
    emit?("onPartial", ["text": t])
  }

  private func onTaskEnded() {
    task = nil; request = nil
    if mode == .capturing && !heard.isEmpty { finish(); return }
    if mode == .waiting || mode == .capturing {
      if mode == .capturing { mode = .waiting; needsWake = true; state("listening") }
      startTask()
    }
  }

  private func finish() {
    let text = heard
    heard = ""
    mode = .waiting; needsWake = true
    startTask()
    state("listening")
    emit?("onUtterance", ["text": text])
  }

  private func tick() {
    let now = Date()
    switch mode {
    case .capturing:
      if !heard.isEmpty && now.timeIntervalSince(lastChange) > 1.5 { finish() }
      else if heard.isEmpty && now.timeIntervalSince(captureBegan) > 7 {
        mode = .waiting; needsWake = true; startTask(); state("listening")
      }
    case .waiting:
      // Fresh recogniser every 40 s so background talk never piles up.
      if now.timeIntervalSince(taskBegan) > 40 { startTask() }
    default: break
    }
  }

  /// Words after the last wake phrase in `text`, or nil if no wake phrase was said.
  static func afterWake(_ text: String, _ words: [String]) -> String? {
    var clean = ""
    for ch in text where !",.!?;:".contains(ch) { clean.append(ch) }
    let lower = clean.lowercased()
    guard lower.count == clean.count else { return nil }
    var best: Range<String.Index>?
    for w in words {
      // every place the phrase occurs as whole words (so "san" never matches inside "thousand")
      var from = lower.startIndex
      while from < lower.endIndex, let r = lower.range(of: w, range: from..<lower.endIndex) {
        let before = r.lowerBound == lower.startIndex || !lower[lower.index(before: r.lowerBound)].isLetter
        let after = r.upperBound == lower.endIndex || !lower[r.upperBound].isLetter
        if before && after && (best == nil || r.upperBound > best!.upperBound) { best = r }
        from = lower.index(after: r.lowerBound)
      }
    }
    guard let r = best else { return nil }
    let offset = lower.distance(from: lower.startIndex, to: r.upperBound)
    return String(clean.dropFirst(offset)).trimmingCharacters(in: .whitespaces)
  }

  // MARK: voice

  func speak(_ text: String) {
    guard mode != .off else { return }
    endTask()
    if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
    mode = .speaking
    let u = AVSpeechUtterance(string: text)
    current = u
    u.voice = Ears.bestVoice()
    u.rate = AVSpeechUtteranceDefaultSpeechRate * 1.04
    synth.usesApplicationAudioSession = true
    synth.speak(u)
    state("speaking")
  }

  func stopSpeaking() {
    if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
  }

  private static func bestVoice() -> AVSpeechSynthesisVoice? {
    let voices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "en-US" }
    return voices.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: "en-US")
  }

  private func doneSpeaking() {
    guard mode == .speaking else { return }
    mode = .waiting; needsWake = true
    startTask()
    state("listening")
    emit?("onSpeakDone", [:])
  }

  // Build 4 waited for `synth.isSpeaking` to turn false here; it can still be true inside this callback,
  // so the ears stayed in "speaking" for good and the wake name was never heard again. Go by the utterance.
  func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { if utterance === self.current { self.current = nil; self.doneSpeaking() } }
  }
  func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { if utterance === self.current { self.current = nil; self.doneSpeaking() } }
  }

  private func state(_ s: String) { emit?("onState", ["state": s]) }
}
