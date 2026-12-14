import Foundation
import UIKit
import ExpoModulesCore
import MWDATCore
import MWDATCamera

/// Eyes: one photo from the glasses' camera, through Meta's Wearables Device Access Toolkit (1.1.x).
/// Each look opens a session, starts the camera, takes one photo and closes everything again, so the
/// camera (and its light) is on only for those few seconds.
/// Pattern follows Meta's CameraAccess sample; the idea of feeding glasses frames to Claude follows
/// VisionClaude (MIT, github.com/mrdulasolutions/visionclaude), whose code targets the older 0.5 toolkit.
struct Fail: LocalizedError {
  let message: String
  init(_ m: String) { message = m }
  var errorDescription: String? { message }
}

/// Lets several callbacks (photo, error, time-out) answer one waiting call exactly once.
final class Once<T>: @unchecked Sendable {
  private var c: CheckedContinuation<T, Error>?
  private let lock = NSLock()
  init(_ c: CheckedContinuation<T, Error>) { self.c = c }
  func finish(_ r: Result<T, Error>) {
    lock.lock(); let k = c; c = nil; lock.unlock()
    k?.resume(with: r)
  }
}

@MainActor
final class Eyes {
  static let shared = Eyes()
  private var configured = false
  private var busy = false
  private var lastUrl = ""
  private var voice: VoiceInvocationsStream?
  private let voiceTokens = ListenerTokenBag()
  /// Called when the wearer says "Hey Meta, start VJ" (experimental at Meta; ignored if not available).
  var onLaunch: (() -> Void)?

  func configure() {
    guard !configured else { return }
    do { try Wearables.configure(); configured = true } catch { NSLog("[VJ] Wearables.configure failed: \(error)") }
  }

  /// registered · registering · available (glasses app found, not connected yet) · unavailable
  var status: String {
    configure()
    guard configured else { return "unavailable" }
    switch Wearables.shared.registrationState {
    case .registered: return "registered"
    case .registering: return "registering"
    case .available: return "available"
    default: return "unavailable"
    }
  }

  /// Opens the Meta AI app so the wearer can allow VJ to use the glasses.
  func connect() async throws {
    configure()
    guard configured else { throw Fail("The glasses part could not start.") }
    do { try await Wearables.shared.startRegistration() } catch { throw Fail(error.localizedDescription) }
  }

  /// Meta AI returns to VJ with a vj://…?metaWearablesAction=… link; hand it to the toolkit.
  func handle(_ url: URL) async {
    guard let c = URLComponents(url: url, resolvingAgainstBaseURL: false),
          c.queryItems?.contains(where: { $0.name == "metaWearablesAction" }) == true,
          url.absoluteString != lastUrl else { return }
    lastUrl = url.absoluteString
    configure()
    do { _ = try await Wearables.shared.handleUrl(url) } catch { NSLog("[VJ] handleUrl: \(error)") }
    startVoiceLaunch()
  }

  func takePhoto() async throws -> Data {
    configure()
    guard configured else { throw Fail("The glasses camera is not set up in this build.") }
    guard !busy else { throw Fail("The camera is still busy.") }
    busy = true
    defer { busy = false }
    let w = Wearables.shared
    guard w.registrationState == .registered else { throw Fail("Connect your glasses camera in the Santy app first.") }

    var permission = try? await w.checkPermissionStatus(.camera)
    if permission != .granted {
      guard UIApplication.shared.applicationState == .active else { throw Fail("Open the Santy app once to allow the glasses camera.") }
      permission = try? await w.requestPermission(.camera)
    }
    guard permission == .granted else { throw Fail("The glasses camera is not allowed yet. Allow it in the Meta AI app.") }

    let session: DeviceSession
    do { session = try w.createSession(deviceSelector: AutoDeviceSelector(wearables: w)) } catch { throw Fail(error.localizedDescription) }
    let bag = ListenerTokenBag()
    defer { bag.clear(); session.stop() }

    // 1. session: wait until the glasses answer
    try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
      let once = Once(c)
      session.statePublisher.listen { s in
        if s == .started { once.finish(.success(())) }
        if s == .stopped { once.finish(.failure(Fail("The glasses ended the connection. Check they are on and unfolded."))) }
      }.store(in: bag)
      session.errorPublisher.listen { e in once.finish(.failure(Fail(e.localizedDescription))) }.store(in: bag)
      do { try session.start() } catch { once.finish(.failure(Fail(error.localizedDescription))) }
      if session.state == .started { once.finish(.success(())) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 12) { once.finish(.failure(Fail("The glasses did not answer. Check they are on and unfolded."))) }
    }

    // 2. camera: start the stream (HEVC keeps working with the app in the background), then one photo
    let made: Camera?
    do { made = try session.addCamera(config: StreamConfiguration(videoCodec: .hvc1, resolution: .medium, frameRate: 15)) } catch { throw Fail(error.localizedDescription) }
    guard let camera = made else { throw Fail("Could not open the glasses camera.") }
    defer { camera.stop() }
    let stream = camera.stream
    let photo: Data = try await withCheckedThrowingContinuation { (c: CheckedContinuation<Data, Error>) in
      let once = Once(c)
      stream.photoDataPublisher.listen { p in once.finish(.success(p.data)) }.store(in: bag)
      stream.errorPublisher.listen { e in once.finish(.failure(Fail(e.localizedDescription))) }.store(in: bag)
      stream.statePublisher.listen { s in
        guard s == .streaming else { return }
        Task {
          try? await Task.sleep(nanoseconds: 600_000_000) // let exposure settle
          if !stream.capturePhoto(format: .jpeg) { once.finish(.failure(Fail("The glasses could not take a photo."))) }
        }
      }.store(in: bag)
      stream.start()
      DispatchQueue.main.asyncAfter(deadline: .now() + 20) { once.finish(.failure(Fail("The photo did not arrive from the glasses."))) }
    }
    return Eyes.shrink(photo)
  }

  /// Longest side 1600 px, JPEG: plenty for Claude to read signs and screens, small enough to upload fast.
  private static func shrink(_ data: Data) -> Data {
    guard let image = UIImage(data: data) else { return data }
    let longest = max(image.size.width, image.size.height) * image.scale
    let scale = min(1, 1600 / max(longest, 1))
    let size = CGSize(width: image.size.width * image.scale * scale, height: image.size.height * image.scale * scale)
    let format = UIGraphicsImageRendererFormat(); format.scale = 1
    let out = UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
    return out.jpegData(compressionQuality: 0.75) ?? data
  }

  /// "Hey Meta, start VJ": Meta AI tells the app, and the app takes your next sentence.
  func startVoiceLaunch() {
    configure()
    guard configured, voice == nil, Wearables.shared.registrationState == .registered,
          let device = Wearables.shared.devices.first else { return }
    do {
      let s = try VoiceInvocationsStream(wearables: Wearables.shared)
      s.invocationsPublisher.listen { [weak self] invocation in
        guard let launch = invocation as? LaunchApp else { return }
        Task { _ = await launch.responseHandle.sendSuccess(actionOutput: nil) }
        Task { @MainActor in self?.onLaunch?() }
      }.store(in: voiceTokens)
      try s.start(deviceIdentifier: device)
      voice = s
    } catch { NSLog("[VJ] voice launch not available: \(error)") }
  }
}

/// Receives the link Meta AI opens after "Connect" and after allowing the camera.
public class VJAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    guard url.absoluteString.contains("metaWearablesAction") else { return false }
    Task { @MainActor in await Eyes.shared.handle(url) }
    return true
  }
}
