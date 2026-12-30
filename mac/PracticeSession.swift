import Carbon.HIToolbox
import Cocoa

// Bit positions match the controls displayed by panel.js.
enum Bindings {
  static let keys = [kVK_ANSI_Q, kVK_ANSI_W, kVK_ANSI_E, kVK_ANSI_R, kVK_ANSI_D, kVK_ANSI_F].map(
    CGKeyCode.init)
  static let move = 1 << keys.count
  static let select = move << 1
  static let recall = select << 1
  static let recallKey = CGKeyCode(kVK_ANSI_B)
  static let all = (recall << 1) - 1
  static let leftHand = (1 << 5) - 1  // Q W E R D
  static let rightHand = (recall - 1) & ~leftHand  // F and both mouse buttons
}

// A missing aim must never cause a cursor warp or suppress left-hand keys.
struct GestureFrame {
  let touchscreen: Bool
  let aim: [Double]?
  let available: Int
  let mask: Int
  let canArm: Bool

  init(_ packet: [String: Any]) {
    touchscreen = packet["touchscreen"] as? Bool == true
    let ready = packet["ready"] as? Bool == true
    // Pause both hands for the guided calibration. Once calibrated, the
    // left hand can still cast independently if the right hand disappears.
    let left = packet["left"] as? Bool == true && (!touchscreen || ready)
    if ready, packet["seen"] as? Bool == true,
      let point = packet["aim"] as? [Double], point.count == 2,
      point.allSatisfy({ (0...1).contains($0) })
    {
      aim = point
    } else {
      aim = nil
    }
    let mouth = packet["mouth"] as? Bool == true && (!touchscreen || ready)
    canArm = ready || left || mouth
    available = (left ? Bindings.leftHand : 0) | (aim != nil ? Bindings.rightHand : 0)
      | (mouth ? Bindings.recall : 0)
    mask = (packet["mask"] as? Int ?? 0) & available
  }

  func cursor(in rect: CGRect) -> CGPoint? {
    guard let aim else { return nil }
    let inset: CGFloat = touchscreen ? 0 : 5
    // Window bounds have an exclusive upper edge. Stay inside the match
    // even if another display starts immediately beyond that edge.
    let end: CGFloat = touchscreen ? 1 : inset
    return CGPoint(
      x: rect.minX + inset + aim[0] * (rect.width - inset - end),
      y: rect.minY + inset + aim[1] * (rect.height - inset - end))
  }
}

struct ButtonLatch {
  private var allowed = 0
  private var previous = 0
  mutating func filter(_ mask: Int, available: Int = Bindings.all) -> Int {
    // An absent hand cannot rearm a held gesture on its return.
    allowed = (allowed | ~mask) & available
    let current = mask & allowed
    defer { previous = current }
    // B is a tap. Hands and mouse buttons retain their hold behavior.
    return current & ~(previous & Bindings.recall)
  }
  mutating func reset() { self = ButtonLatch() }
}

// Pausing output never clears the user's arm choice. Bind only to the
// selected match so a later game cannot inherit an earlier practice session.
struct PracticeSession {
  private(set) var target: pid_t?
  private(set) var live = false
  var armed: Bool { target != nil }
  mutating func arm(_ pid: pid_t) {
    target = pid
    live = false
  }
  mutating func stop() {
    target = nil
    live = false
  }
  mutating func pause() { live = false }
  mutating func accept(
    game: pid_t?, focused: pid_t?, visible: Bool,
    trusted: Bool, tracking: Bool, age: Double
  ) -> Bool {
    live =
      armed && target == game && target == focused && visible && trusted
      && tracking && age >= 0 && age <= 0.45
    return live
  }
}
