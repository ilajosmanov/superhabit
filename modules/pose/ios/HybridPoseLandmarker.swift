import Accelerate
import CoreMotion
import CoreVideo
import Foundation
import MediaPipeTasksVision
import NitroModules
import UIKit
import VisionCamera
import os

// Keep detection and the result contract at parity with HybridPoseLandmarker.kt.
class HybridPoseLandmarker: HybridPoseLandmarkerSpec {
  private let lock = NSLock()
  private var landmarker: PoseLandmarker?
  private var closed = false
  private var failed = false
  private var delegate: Delegate = .GPU
  private var detectFailures = 0

  // Nitro hands each call to the JS thread asynchronously, so inference never waits on JS.
  var onResult: ((PoseDetection) -> Void)?
  var onFailed: ((String) -> Void)?

  private func create(_ delegate: Delegate) throws -> PoseLandmarker {
    guard let path = Self.modelPath else {
      throw RuntimeError.error(withMessage: "pose_landmarker_full.task is missing from the app")
    }
    let options = PoseLandmarkerOptions()
    options.baseOptions.modelAssetPath = path
    options.baseOptions.delegate = delegate
    // VIDEO mode tracks the body between frames (smoother, fewer jumps) and stays synchronous.
    options.runningMode = .video
    options.numPoses = 1
    // Keep presence at MediaPipe's 0.5: 0.7 drops a deep pike; onItsHead handles a wrong track.
    return try PoseLandmarker(options: options)
  }

  /// The model, shipped in the pod's own resource bundle (the same file as the Android asset).
  private static let modelPath: String? = {
    let here = Bundle(for: HybridPoseLandmarker.self)
    let bundle = here.url(forResource: "RepRepGoPose", withExtension: "bundle").flatMap(Bundle.init(url:))
    return (bundle ?? here).path(forResource: "pose_landmarker_full", ofType: "task")
      ?? Bundle.main.path(forResource: "pose_landmarker_full", ofType: "task")
  }()

  // MARK: Orientation

  // The back mount needs 90° in portrait (measured on an iPhone 13), 0° in landscapeRight. Apple's front
  // table by interface (portrait .leftMirrored, landscapeRight .downMirrored, landscapeLeft .upMirrored)
  // gives the selfie view; un-flipped, the true scene Android's landmarks use is a plain turn of 90/180/0.
  // shortcut: the front values come from that table, not a phone; raise your right hand: joint 16 must rise.
  private static func mountRotation(_ interface: UIInterfaceOrientation, front: Bool) -> Int {
    let back: Int
    switch interface {
    case .landscapeRight: back = 0
    case .portraitUpsideDown: back = 270
    case .landscapeLeft: back = 180
    default: back = 90
    }
    return front ? (540 - back) % 360 : back
  }

  // R⁻¹(degrees) returns an upright point to the unmirrored sensor buffer.
  private static func inBuffer(_ x: Double, _ y: Double, degrees: Int) -> (Double, Double) {
    switch degrees {
    case 90: return (y, 1 - x)
    case 180: return (1 - x, 1 - y)
    case 270: return (1 - y, x)
    default: return (x, y)
    }
  }

  // MARK: Upright buffer

  private var uprightPixels: CVPixelBuffer?

  // Physical rotation keeps a standing person tracked more reliably than MediaPipe's orientation option.
  private func uprightBuffer(_ pixels: CVPixelBuffer, rotation: Int) throws -> CVPixelBuffer {
    let rawWidth = CVPixelBufferGetWidth(pixels)
    let rawHeight = CVPixelBufferGetHeight(pixels)
    let sideways = rotation == 90 || rotation == 270
    let width = sideways ? rawHeight : rawWidth
    let height = sideways ? rawWidth : rawHeight
    let output: CVPixelBuffer
    if let cached = uprightPixels, CVPixelBufferGetWidth(cached) == width,
      CVPixelBufferGetHeight(cached) == height
    {
      output = cached
    } else {
      // IOSurface backing lets MediaPipe use the cached buffer with its GPU delegate too.
      let attributes: [String: Any] = [kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()]
      var buffer: CVPixelBuffer?
      let status = CVPixelBufferCreate(
        kCFAllocatorDefault, width, height, kCVPixelFormatType_32BGRA, attributes as CFDictionary, &buffer)
      guard status == kCVReturnSuccess, let buffer else {
        throw RuntimeError.error(withMessage: "could not allocate upright pixel buffer: \(status)")
      }
      uprightPixels = buffer
      output = buffer
    }
    let sourceStatus = CVPixelBufferLockBaseAddress(pixels, .readOnly)
    guard sourceStatus == kCVReturnSuccess else {
      throw RuntimeError.error(withMessage: "could not lock camera pixel buffer: \(sourceStatus)")
    }
    defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
    let outputStatus = CVPixelBufferLockBaseAddress(output, [])
    guard outputStatus == kCVReturnSuccess else {
      throw RuntimeError.error(withMessage: "could not lock upright pixel buffer: \(outputStatus)")
    }
    defer { CVPixelBufferUnlockBaseAddress(output, []) }
    guard let sourceBase = CVPixelBufferGetBaseAddress(pixels),
      let outputBase = CVPixelBufferGetBaseAddress(output)
    else {
      throw RuntimeError.error(withMessage: "pixel buffer has no base address")
    }
    let sourceStride = CVPixelBufferGetBytesPerRow(pixels)
    let outputStride = CVPixelBufferGetBytesPerRow(output)
    var source = vImage_Buffer(
      data: sourceBase, height: vImagePixelCount(rawHeight), width: vImagePixelCount(rawWidth), rowBytes: sourceStride)
    var destination = vImage_Buffer(
      data: outputBase, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: outputStride)
    let turn: UInt8
    switch rotation {
    case 90: turn = UInt8(kRotate90DegreesClockwise)
    case 180: turn = UInt8(kRotate180DegreesClockwise)
    case 270: turn = UInt8(kRotate270DegreesClockwise)
    default: turn = UInt8(kRotate0DegreesClockwise)
    }
    // A stack pixel avoids allocating a background-color array on every frame.
    var background: UInt32 = 0
    let status = withUnsafeBytes(of: &background) { bytes in
      vImageRotate90_ARGB8888(
        &source, &destination, turn, bytes.baseAddress!.assumingMemoryBound(to: UInt8.self), vImage_Flags(kvImageNoFlags))
    }
    guard status == kvImageNoError else {
      throw RuntimeError.error(withMessage: "could not rotate camera pixel buffer: \(status)")
    }
    return output
  }

  // MARK: Gravity

  private var motion: CMMotionManager?
  private let motionQueue = OperationQueue()
  // Main and CoreMotion only take this small lock, never the detector's inference lock.
  private let orientationLock = NSLock()
  // Negate iOS gravity (in g) to read Android's "up" in phone axes: x right, y up, z out of the screen.
  private var up: (Double, Double, Double)?
  private var interface: UIInterfaceOrientation = .portrait
  private var interfaceRefreshPending = false
  private var interfaceRefreshedNs: UInt64 = 0

  private func startGravity() {
    let manager = CMMotionManager()
    guard manager.isDeviceMotionAvailable else {
      // Positions need gravity to distinguish standing from lying down.
      reportFailure("no gravity sensor available")
      return
    }
    manager.deviceMotionUpdateInterval = 1.0 / 60
    manager.startDeviceMotionUpdates(to: motionQueue) { [weak self] data, _ in
      guard let self, let g = data?.gravity else { return }
      self.orientationLock.lock()
      self.up = (-g.x, -g.y, -g.z)
      self.orientationLock.unlock()
    }
    motion = manager
  }

  /// Reads the interface orientation on the main thread for the next frames.
  private func refreshInterface() {
    orientationLock.lock()
    // A few reads a second follow a turn; one per frame would queue ~30 main-thread jobs a second.
    let now = DispatchTime.now().uptimeNanoseconds
    if interfaceRefreshPending || now - interfaceRefreshedNs < 250_000_000 {
      orientationLock.unlock()
      return
    }
    interfaceRefreshPending = true
    interfaceRefreshedNs = now
    orientationLock.unlock()
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
      let orientation = scene?.interfaceOrientation
      self.orientationLock.lock()
      if let orientation { self.interface = orientation }
      self.interfaceRefreshPending = false
      self.orientationLock.unlock()
    }
  }

  // Down is unit length in landmark axes: x right, y down, z away from the camera.
  // shortcut: the axes' signs were measured on Android; re-measure them on an iPhone in landscape and front.
  // shortcut: the cached interface can lag a flip; use frame-bound orientation if mid-set flips misread positions.
  private static func down(
    front: Bool, up: (Double, Double, Double)?, interface: UIInterfaceOrientation
  ) -> PoseVector? {
    guard let g = up else { return nil }
    let n = (g.0 * g.0 + g.1 * g.1 + g.2 * g.2).squareRoot()
    if n < 0.1 { return nil }
    // "Up" in the screen's axes (x right, y up). landscapeRight is Android's ROTATION_90.
    let (x, y): (Double, Double)
    switch interface {
    case .landscapeRight: (x, y) = (-g.1, g.0)
    case .portraitUpsideDown: (x, y) = (-g.0, -g.1)
    case .landscapeLeft: (x, y) = (g.1, -g.0)
    default: (x, y) = (g.0, g.1)
    }
    let sign: Double = front ? -1 : 1
    return PoseVector(x: -sign * x / n, y: y / n, z: g.2 / n)
  }

  // MARK: Timestamps

  private var lastTimestampMs = 0
  private var offsetMs = 0

  private func nextTimestampMs(_ rawMs: Int) -> Int {
    var ts = rawMs + offsetMs
    // MediaPipe needs strictly increasing timestamps and a flipped camera may start on an earlier clock.
    // Only a clock going backwards is rebased: a forward gap is real time the counters must see.
    if ts <= lastTimestampMs {
      offsetMs = lastTimestampMs + 33 - rawMs
      ts = rawMs + offsetMs
    }
    lastTimestampMs = ts
    return ts
  }

  /// Mean luma (BT.601), 0..255, of a GRID×GRID grid of pixels of a BGRA buffer.
  private static func brightness(_ buffer: CVPixelBuffer) -> Double {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return 0 }
    let bytes = base.assumingMemoryBound(to: UInt8.self)
    let width = CVPixelBufferGetWidth(buffer)
    let height = CVPixelBufferGetHeight(buffer)
    let rowStride = CVPixelBufferGetBytesPerRow(buffer)
    var sum = 0
    for row in 0..<grid {
      let rowStart = (2 * row + 1) * height / (2 * grid) * rowStride
      for col in 0..<grid {
        let i = rowStart + (2 * col + 1) * width / (2 * grid) * 4
        let b = Int(bytes[i]), g = Int(bytes[i + 1]), r = Int(bytes[i + 2])
        sum += (77 * r + 150 * g + 29 * b) >> 8
      }
    }
    return Double(sum) / Double(grid * grid)
  }

  // MARK: Detection

  private var headDownFrames = 0
  private var searchedAfresh = false

  // Gravity puts a wrong track's ankles 0.2 m above its hips and its nose 0.2 m below them.
  private static func onItsHead(_ world: [PoseLandmark], down: PoseVector?) -> Bool {
    guard let down, world.count >= 29 else { return false }
    func drop(_ index: Int) -> Double {
      let point = world[index]
      return point.x * down.x + point.y * down.y + point.z * down.z
    }
    let hips = (drop(23) + drop(24)) / 2
    return (drop(27) + drop(28)) / 2 - hips < -0.2 && drop(0) - hips > 0.2
  }

  func detect(frame: any HybridFrameSpec, front: Bool) throws {
    lock.lock()
    defer { lock.unlock() }
    if closed || failed { return }

    do {
      guard let native = frame as? NativeFrame, let sample = native.sampleBuffer,
        let pixels = CMSampleBufferGetImageBuffer(sample)
      else {
        return reportFailure("frame has no pixel buffer")
      }
      let format = CVPixelBufferGetPixelFormatType(pixels)
      if format != kCVPixelFormatType_32BGRA {
        return reportFailure("expected BGRA frames (pixelFormat 'rgb'), got format \(format)")
      }
      let ts = nextTimestampMs(Int(frame.timestamp * 1000))
      let started = DispatchTime.now().uptimeNanoseconds
      if landmarker == nil {
        landmarker = createDetector()
        if landmarker != nil { startGravity() }
      }
      guard landmarker != nil, !failed else { return }
      refreshInterface()

      orientationLock.lock()
      let interface = self.interface
      let up = self.up
      orientationLock.unlock()
      // The mount and the interface give the turn: VisionCamera's frame.orientation flips 90↔270 in a
      // portrait-locked workout.
      let rotation = Self.mountRotation(interface, front: front)
      if rotation != lastRotation || front != lastFront {
        Self.log.info("rotation: \(rotation), front: \(front)")
        lastRotation = rotation
        lastFront = front
      }
      let brightness = Self.brightness(pixels)
      let upright = try uprightBuffer(pixels, rotation: rotation)
      let image = try MPImage(pixelBuffer: upright, orientation: .up)
      let inferenceStart = DispatchTime.now().uptimeNanoseconds
      guard let detected = try landmarker?.detect(videoFrame: image, timestampInMilliseconds: ts) else { return }
      let inferenceNs = DispatchTime.now().uptimeNanoseconds - inferenceStart
      detectFailures = 0

      let pose = detected.landmarks.first ?? []
      let world = detected.worldLandmarks.first
      // Inference already sees the unmirrored upright picture that the exercises expect.
      let landmarks = pose.map { point -> PoseLandmark in
        return PoseLandmark(
          x: Double(point.x), y: Double(point.y), z: Double(point.z),
          visibility: point.visibility?.doubleValue ?? 0, presence: point.presence?.doubleValue)
      }
      // The contract keeps presence on image landmarks only.
      let worldLandmarks = (world ?? []).map { point -> PoseLandmark in
        return PoseLandmark(
          x: Double(point.x), y: Double(point.y), z: Double(point.z),
          visibility: point.visibility?.doubleValue ?? 0, presence: nil)
      }
      let gravity = Self.down(front: front, up: up, interface: interface)
      if world == nil || !Self.onItsHead(worldLandmarks, down: gravity) {
        headDownFrames = 0
        // A body seen the right way up ends the episode; no body at all does not.
        if world != nil { searchedAfresh = false }
      } else if !searchedAfresh {
        headDownFrames += 1
        if headDownFrames >= Self.headDownFrameLimit {
          // Once per episode: a fresh search that finds the same body is believed.
          searchedAfresh = true
          headDownFrames = 0
          Self.log.info("body on its head, searching afresh")
          // PoseLandmarker has no public close(); releasing it tears down its task runner.
          landmarker = nil
          do {
            landmarker = try create(delegate)
          } catch {
            return reportFailure(error.localizedDescription)
          }
        }
      }
      let width = Double(CVPixelBufferGetWidth(pixels))
      let height = Double(CVPixelBufferGetHeight(pixels))
      // Camera points are the normalized raw buffer (convertFramePointToCameraPoint is an identity on
      // R(frame.orientation) of it under mirrorMode auto): undo the turn.
      let cameraLandmarks = pose.map { point -> PoseCameraPoint in
        let (x, y) = Self.inBuffer(Double(point.x), Double(point.y), degrees: rotation)
        return PoseCameraPoint(x: x, y: y)
      }
      let sideways = rotation == 90 || rotation == 270
      lastDown = gravity
      lastBrightness = brightness
      lastPresence = landmarks.first?.presence
      inferenceTotalNs += inferenceNs
      logSpeed(DispatchTime.now().uptimeNanoseconds - started)
      onResult?(
        PoseDetection(
          timestampMs: Double(ts),
          landmarks: landmarks,
          worldLandmarks: worldLandmarks,
          down: gravity,
          cameraLandmarks: cameraLandmarks,
          brightness: brightness,
          inferenceMs: Double(inferenceNs) / 1e6,
          frameWidth: sideways ? height : width,
          frameHeight: sideways ? width : height,
          rotation: Double(rotation),
          delegate: delegate == .GPU ? .gpu : .cpu
        ))
    } catch {
      Self.log.error("detect failed: \(error.localizedDescription, privacy: .public)")
      detectFailures += 1
      if detectFailures < Self.maxDetectFailures { return }
      if delegate == .GPU {
        delegate = .CPU
        detectFailures = 0
        landmarker = nil
        do {
          landmarker = try create(.CPU)
          Self.log.warning("GPU inference failed, using CPU")
        } catch {
          reportFailure(error.localizedDescription)
        }
      } else {
        reportFailure(error.localizedDescription)
      }
    }
  }

  func close() throws {
    lock.lock()
    defer { lock.unlock() }
    if closed { return }
    closed = true
    onResult = nil
    onFailed = nil
    motion?.stopDeviceMotionUpdates()
    motion = nil
    landmarker = nil
    uprightPixels = nil
  }

  deinit {
    motion?.stopDeviceMotionUpdates()
  }

  // GPU is faster and runs cooler over a whole workout; if it is refused, fall back to CPU.
  private func createDetector() -> PoseLandmarker? {
    do {
      let detector: PoseLandmarker
      do {
        detector = try create(.GPU)
      } catch {
        Self.log.warning("GPU delegate failed, using CPU: \(error.localizedDescription, privacy: .public)")
        delegate = .CPU
        detector = try create(.CPU)
      }
      Self.log.info("delegate: \(self.delegate == .GPU ? "GPU" : "CPU")")
      return detector
    } catch {
      Self.log.error("detector creation failed: \(error.localizedDescription, privacy: .public)")
      reportFailure(error.localizedDescription)
      return nil
    }
  }

  // MARK: Log

  private static let log = Logger(subsystem: "app.reprepgo", category: "PoseLandmarker")
  private var lastRotation = -1
  private var lastFront: Bool?
  private var lastDown: PoseVector?
  private var lastBrightness = 0.0
  private var lastPresence: Double?
  private var windowStart: UInt64 = 0
  private var frames = 0
  private var busyNs: UInt64 = 0
  private var inferenceTotalNs: UInt64 = 0

  // Console.app every 5 s: fps, ms/frame, delegate, inference, brightness, presence, down.
  private func logSpeed(_ ns: UInt64) {
    let now = DispatchTime.now().uptimeNanoseconds
    if frames == 0 { windowStart = now - ns }
    frames += 1
    busyNs += ns
    let elapsed = now - windowStart
    if elapsed < 5_000_000_000 { return }
    let d = lastDown.map { String(format: "(%.2f, %.2f, %.2f)", $0.x, $0.y, $0.z) } ?? "none"
    let p = lastPresence.map { String(format: "%.2f", $0) } ?? "none"
    let line = String(
      format: "%.1f fps, %.1f ms/frame (%@), inference %.1f ms, brightness %.0f, presence %@, down %@",
      Double(frames) * 1e9 / Double(elapsed), Double(busyNs) / 1e6 / Double(frames),
      delegate == .GPU ? "GPU" : "CPU", Double(inferenceTotalNs) / 1e6 / Double(frames), lastBrightness, p, d)
    Self.log.info("\(line, privacy: .public)")
    frames = 0
    busyNs = 0
    inferenceTotalNs = 0
  }

  private func reportFailure(_ message: String) {
    if failed { return }
    failed = true
    Self.log.warning("\(message, privacy: .public)")
    onFailed?(message)
  }

  private static let grid = 32
  private static let maxDetectFailures = 3
  private static let headDownFrameLimit = 3
}
