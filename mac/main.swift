import AVFoundation
import Carbon.HIToolbox
import Cocoa
import WebKit

let gameID = "com.riotgames.LeagueofLegends.GameClient"
let testFile =
  CommandLine.arguments.count >= 3 && CommandLine.arguments[1] == "--self-test"
  ? CommandLine.arguments[2] : nil
let clock = { ProcessInfo.processInfo.systemUptime }

final class Input {
  var posted = 0
  private(set) var recalls = 0
  private var held = 0
  private var location = CGPoint.zero
  private var pid: pid_t = 0
  private var latch = ButtonLatch()
  private let keys = Bindings.keys
  private let source = CGEventSource(stateID: .privateState)
  private func buttons(_ mask: Int, releasing: Bool = false) {
    guard testFile == nil else { return }
    for i in 0..<(keys.count + 3) {
      let bit = 1 << i
      guard (mask ^ held) & bit != 0 else { continue }
      let down = mask & bit != 0
      var event: CGEvent?
      if i < keys.count || bit == Bindings.recall {
        let key = bit == Bindings.recall ? Bindings.recallKey : keys[i]
        event = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: down)
      } else {
        let right = bit == Bindings.move
        let kind: CGEventType =
          right ? (down ? .rightMouseDown : .rightMouseUp) : (down ? .leftMouseDown : .leftMouseUp)
        event = CGEvent(
          mouseEventSource: source, mouseType: kind, mouseCursorPosition: location,
          mouseButton: right ? .right : .left)
        event?.setIntegerValueField(.mouseEventClickState, value: 1)
      }
      event?.flags = []
      if releasing && NSWorkspace.shared.frontmostApplication?.processIdentifier != pid {
        event?.postToPid(pid)
      } else {
        event?.post(tap: .cghidEventTap)
        if bit == Bindings.recall && down && event != nil { recalls += 1 }
      }
    }
    held = mask
  }
  func release() {
    buttons(0, releasing: true)
    latch.reset()
  }
  func update(_ gestures: GestureFrame, _ rect: CGRect, _ process: pid_t) {
    guard testFile == nil,
      NSWorkspace.shared.frontmostApplication?.processIdentifier == process
    else {
      release()
      return
    }
    pid = process
    // Require a neutral observation for each control after switching in.
    let filtered = latch.filter(gestures.mask, available: gestures.available)
    if let point = gestures.cursor(in: rect) {
      movePointer(point)
    } else if held & (Bindings.move | Bindings.select) != 0 {
      // Release our last pinch at the actual cursor if the mouse has moved.
      location = CGEvent(source: nil)?.location ?? location
    }
    buttons(filtered)
  }
  private func movePointer(_ point: CGPoint) {
    location = point
    let drag =
      held & Bindings.move != 0
      ? CGEventType.rightMouseDragged
      : held & Bindings.select != 0 ? .leftMouseDragged : .mouseMoved
    let move = CGEvent(
      mouseEventSource: source, mouseType: drag, mouseCursorPosition: location,
      mouseButton: held & Bindings.move != 0 ? .right : .left)
    if let move {
      move.post(tap: .cghidEventTap)
      posted += 1
    }
  }
}

final class Camera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let session = AVCaptureSession()
  let queue = DispatchQueue(label: "local.handlab.camera")
  let context = CIContext(options: [.cacheIntermediates: false])
  let semaphore = DispatchSemaphore(value: 1)
  var deliver: ((Data, Double) -> Void)?
  func start(_ callback: @escaping (Bool) -> Void) {
    queue.async {
      if self.session.inputs.isEmpty {
        guard let device = AVCaptureDevice.default(for: .video),
          let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input)
        else {
          DispatchQueue.main.async { callback(false) }
          return
        }
        self.session.beginConfiguration()
        if self.session.canSetSessionPreset(.hd1280x720) {
          self.session.sessionPreset = .hd1280x720
        }
        self.session.addInput(input)
        let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.setSampleBufferDelegate(self, queue: self.queue)
        self.session.addOutput(output)
        if let connection = output.connection(with: .video), connection.isVideoMirroringSupported {
          connection.automaticallyAdjustsVideoMirroring = false
          connection.isVideoMirrored = false
        }
        self.session.commitConfiguration()
      }
      self.session.startRunning()
      DispatchQueue.main.async { callback(self.session.isRunning) }
    }
  }
  func stop() { queue.async { self.session.stopRunning() } }
  func captureOutput(
    _ output: AVCaptureOutput, didOutput sample: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    guard let buffer = CMSampleBufferGetImageBuffer(sample),
      semaphore.wait(timeout: .now()) == .success
    else { return }
    let time = clock()
    let image = CIImage(cvPixelBuffer: buffer)
    let ratio = min(1, 960 / image.extent.width)
    let scaled = image.transformed(by: CGAffineTransform(scaleX: ratio, y: ratio))
    guard
      let data = context.jpegRepresentation(
        of: scaled, colorSpace: CGColorSpaceCreateDeviceRGB(),
        options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.82])
    else {
      semaphore.signal()
      return
    }
    DispatchQueue.main.async { self.deliver?(data, time) }
  }
}

final class Controller: NSObject, NSApplicationDelegate, WKScriptMessageHandler,
  WKNavigationDelegate
{
  var web: WKWebView!
  var window: NSWindow!
  var camera = Camera()
  var input = Input()
  var hotKey: EventHotKeyRef?
  var session = PracticeSession()
  var ready = false, running = false, controlsReady = false, trusted = false
  var game: pid_t?
  var visible = false
  var frame = CGRect.zero
  var current = 0, pending = 0
  var captured = 0.0, last = 0.0, nextPoll = 0.0
  var note = ""
  var activity: NSObjectProtocol?
  func applicationDidFinishLaunching(_ notification: Notification) {
    let config = WKWebViewConfiguration()
    config.preferences.inactiveSchedulingPolicy = .none
    config.websiteDataStore = .nonPersistent()
    config.userContentController.add(self, name: "handlab")
    let panelHeight = min(790, (NSScreen.main?.visibleFrame.height ?? 750) - 50)
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: 960, height: panelHeight), configuration: config)
    web.navigationDelegate = self
    window = NSWindow(
      contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable], backing: .buffered,
      defer: false)
    window.title = "Handlab Practice"
    window.contentView = web
    window.isReleasedWhenClosed = false
    window.appearance = NSAppearance(named: .darkAqua)
    window.center()
    if testFile == nil {
      let menu = NSMenu()
      let item = menu.addItem(withTitle: "Handlab Practice", action: nil, keyEquivalent: "")
      let appMenu = NSMenu()
      appMenu.addItem(
        withTitle: "Quit Handlab Practice", action: #selector(NSApplication.terminate(_:)),
        keyEquivalent: "q")
      item.submenu = appMenu
      NSApp.mainMenu = menu
      window.makeKeyAndOrderFront(nil)
      NSApp.activate(ignoringOtherApps: true)
      installStop()
    }
    let page = Bundle.main.url(forResource: "index", withExtension: "html")!
    web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    camera.deliver = { [weak self] data, time in
      guard let self else { return }
      if !self.running {
        self.camera.semaphore.signal()
        return
      }
      self.push(data, time)
    }
    Timer.scheduledTimer(withTimeInterval: 0.06, repeats: true) { [weak self] _ in self?.tick() }
    if testFile != nil {
      DispatchQueue.main.asyncAfter(deadline: .now() + 18) {
        print("Self-test timed out")
        exit(1)
      }
    }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ notification: Notification) {
    disarm()
    camera.stop()
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    decisionHandler(
      action.request.url == Bundle.main.url(forResource: "index", withExtension: "html")
        ? .allow : .cancel)
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    disarm()
    camera.stop()
    NSApp.terminate(nil)
  }
  func installStop() {
    var type = EventTypeSpec(
      eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
    let status = InstallEventHandler(
      GetApplicationEventTarget(),
      { _, _, _ in
        if let app = NSApp.delegate as? Controller { app.disarm("Stopped with ⌘ ⌥ K.") }
        return noErr
      }, 1, &type, nil, nil)
    if status == noErr {
      RegisterEventHotKey(
        UInt32(kVK_ANSI_K), UInt32(cmdKey | optionKey),
        EventHotKeyID(signature: 0x484c_4142, id: 1), GetApplicationEventTarget(), 0, &hotKey)
    }
  }
  func refreshGame() {
    trusted = AXIsProcessTrusted()
    let games = Set(
      NSRunningApplication.runningApplications(withBundleIdentifier: gameID).map {
        $0.processIdentifier
      })
    // A full-screen match on another Space can be armed but cannot
    // receive any events until a real on-screen window is found.
    game = games.count == 1 ? games.first : nil
    visible = false
    guard !games.isEmpty,
      let windows = CGWindowListCopyWindowInfo(
        [.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
    else { return }
    if let (pid, rect) = matchWindow(windows, games: games) {
      game = pid
      visible = true
      frame = rect
      return
    }
  }
  func disarm(_ reason: String = "") {
    session.stop()
    input.release()
    if let token = activity {
      ProcessInfo.processInfo.endActivity(token)
      activity = nil
    }
    note = reason
  }
  var canArm: Bool {
    !session.armed && running && trusted && game != nil && hotKey != nil && controlsReady
      && clock() - last < 0.5
      && testFile == nil
  }
  func pauseOutput() {
    session.pause()
    input.release()
  }
  func tick() {
    guard ready, testFile == nil else { return }
    let time = clock()
    let poll = time >= nextPoll
    if poll {
      nextPoll = time + 0.35
      refreshGame()
    }
    if session.live
      && (time - last > 0.5 || game != session.target || !trusted || !visible
        || NSWorkspace.shared.frontmostApplication?.processIdentifier != session.target)
    {
      pauseOutput()
    }
    if poll { state() }
  }
  func state() {
    var hint = note
    if session.live {
      hint = "Live in League. Switch away to pause."
    } else if session.armed {
      if !running {
        hint = "Camera off. Start it to resume."
      } else if !trusted {
        hint = "Paused. Restore Accessibility access to resume."
      } else if game != session.target {
        hint = "Match ended or unavailable. Disarm before changing matches."
      } else if clock() - last > 0.5 {
        hint = "Paused. Waiting for fresh camera frames."
      } else if !visible
        || NSWorkspace.shared.frontmostApplication?.processIdentifier != session.target
      {
        hint = "Return to your practice match to resume. Open your fingers first."
      } else {
        hint = "Show your left hand to cast or point your right index to aim."
      }
    } else if hint.isEmpty {
      if hotKey == nil && testFile == nil {
        hint = "⌘ ⌥ K is unavailable. Close conflicting shortcuts and restart."
      } else if !running {
        hint = "Start the camera to preview gestures."
      } else if !trusted {
        hint = "Allow Handlab Practice in System Settings → Accessibility."
      } else if game == nil {
        hint = "Enter a Practice Tool match."
      } else if !controlsReady {
        hint = "Show your left hand to cast or hold your right index steady to calibrate."
      } else {
        hint = "Ready. Arm, then switch to your practice match."
      }
    }
    let display = (window.screen?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")]
      as? NSNumber)?.uint32Value ?? CGMainDisplayID()
    let bounds = CGDisplayBounds(display)
    let mm = CGDisplayScreenSize(display).width
    let data: [String: Any] = [
      "live": session.live, "armed": session.armed, "camera": running, "game": game != nil,
      "posted": input.posted, "recalls": input.recalls, "visible": visible,
      "trusted": trusted, "canArm": canArm, "hint": hint,
      "aspect": frame.height > 0 ? frame.width / frame.height : bounds.width / max(1, bounds.height),
      "inchPoints": mm > 0 ? bounds.width * 25.4 / mm : 0,
    ]
    if let json = try? JSONSerialization.data(withJSONObject: data) {
      web.evaluateJavaScript("panelState(" + String(decoding: json, as: UTF8.self) + ")")
    }
  }
  func push(_ data: Data, _ timestamp: Double, testMouth: Bool = false) {
    current += 1
    pending = current
    captured = timestamp
    web.evaluateJavaScript(
      "void receiveFrame('" + data.base64EncodedString() + "'," + String(current) + "," + String(testMouth) + ")"
    ) { [weak self] _, err in
      if let err { self?.fail(err.localizedDescription) }
    }
  }
  func finish() {
    if pending != 0 {
      pending = 0
      camera.semaphore.signal()
    }
  }
  func fail(_ details: String) {
    if testFile != nil {
      print(details)
      exit(1)
    }
    pauseOutput()
    note = "Camera or model error. Restart the app."
    running = false
    camera.stop()
    finish()
    state()
    print(details)
  }
  func receive(_ packet: [String: Any]) {
    guard packet["id"] as? Int == pending, pending > 0 else { return }
    finish()
    guard running else { return }
    let gestures = GestureFrame(packet)
    controlsReady = gestures.canArm
    if let file = testFile {
      if current == 16 {
        let ok = packet["sample"] as? Bool == true && gestures.mask == 0
          && gestures.available & Bindings.recall == 0
        print("Mouth sample test with disabled output:", packet)
        exit(ok ? 0 : 1)
      }
      if current == 15 {
        let mouseOK = gestures.aim == nil && gestures.available == Bindings.leftHand
          && packet["seen"] as? Bool == false && packet["ready"] as? Bool == true
          && packet["mask"] as? Int == 0
        print("Mouse model test with disabled output:", packet)
        if mouseOK && CommandLine.arguments.count == 4 {
          let portrait = URL(fileURLWithPath: CommandLine.arguments[3])
          push(try! Data(contentsOf: portrait), clock(), testMouth: true)
          return
        }
        exit(mouseOK ? 0 : 1)
      }
      if packet["seen"] as? Bool != true {
        print("No hand detected")
        exit(1)
      }
      if current < 14 {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
          self.push(try! Data(contentsOf: URL(fileURLWithPath: file)), clock())
        }
        return
      }
      print("Laser model test with disabled output:", packet)
      guard gestures.aim != nil else { exit(1) }
      // Verify the same fixture switches to casting only, even if it has two hands.
      web.evaluateJavaScript("""
        document.getElementById('mode').value = 'Mouse';
        document.getElementById('mode').dispatchEvent(new Event('change'));
        void 0
        """) { [weak self] _, error in
          if let error { self?.fail(error.localizedDescription); return }
          self?.push(try! Data(contentsOf: URL(fileURLWithPath: file)), clock())
        }
      return
    }
    let now = clock()
    let age = now - captured
    if age <= 0.45 { last = now }
    guard let pid = session.target else { return }
    let focused = NSWorkspace.shared.frontmostApplication?.processIdentifier
    guard focused == pid, packet["mask"] is Int else {
      pauseOutput()
      return
    }
    if !session.live { refreshGame() }
    guard
      session.accept(
        game: game, focused: focused, visible: visible, trusted: trusted,
        tracking: gestures.available != 0, age: age)
    else {
      pauseOutput()
      return
    }
    input.update(gestures, frame, pid)
  }
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, let data = message.body as? [String: Any],
      let type = data["type"] as? String
    else { return }
    switch type {
    case "frame":
      receive(data)
      return
    case "error":
      fail(data["detail"] as? String ?? "Unknown error")
      return
    case "ready":
      ready = true
      if let file = testFile {
        running = true
        state()
        push(try! Data(contentsOf: URL(fileURLWithPath: file)), clock())
        return
      }
      if let values = UserDefaults.standard.array(forKey: "curlLevels") as? [Int],
        let json = try? JSONSerialization.data(withJSONObject: values)
      {
        web.evaluateJavaScript("restoreCurls(" + String(decoding: json, as: UTF8.self) + ")")
      }
      if let value = UserDefaults.standard.object(forKey: "selectPinch") as? Int,
        (0...100).contains(value)
      {
        web.evaluateJavaScript("restoreSelect(" + String(value) + ")")
      }
      refreshGame()
    case "selectPinch":
      if testFile == nil, let value = data["value"] as? Int, (0...100).contains(value) {
        UserDefaults.standard.set(value, forKey: "selectPinch")
      }
      return
    case "curls":
      if testFile == nil, let values = data["values"] as? [Int], values.count == 7,
        values.allSatisfy({ (-100...100).contains($0) })
      {
        UserDefaults.standard.set(values, forKey: "curlLevels")
      }
      return
    case "permissions":
      if !trusted {
        _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
        NSWorkspace.shared.open(
          URL(
            string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!
        )
      }
    case "camera":
      guard !running else { return }
      note = "Waiting for camera access…"
      AVCaptureDevice.requestAccess(for: .video) { granted in
        DispatchQueue.main.async {
          if granted {
            self.camera.start { ok in
              self.running = ok
              self.note = ok ? "" : "No available camera. Close other camera apps."
              self.state()
            }
          } else {
            self.note = "Allow camera access in System Settings → Privacy & Security → Camera."
            self.state()
          }
        }
      }
    case "close":
      pauseOutput()
      running = false
      camera.stop()
      finish()
      controlsReady = false
    case "stop": disarm()
    case "reset":
      pauseOutput()
      controlsReady = false
    case "arm":
      refreshGame()
      guard canArm, let game else { return }
      input.posted = 0
      session.arm(game)
      note = ""
      activity = ProcessInfo.processInfo.beginActivity(
        options: [.userInitiatedAllowingIdleSystemSleep], reason: "Hand tracking")
    default: return
    }
    state()
  }
}
let delegate = Controller()
let app = NSApplication.shared
app.setActivationPolicy(testFile == nil ? .regular : .accessory)
app.delegate = delegate
app.run()
