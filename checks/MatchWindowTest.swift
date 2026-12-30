import Cocoa

@main
struct WindowTest {
  static func main() {
    var session = PracticeSession()
    func accepts(
      _ focus: pid_t? = 56, game: pid_t? = 56, visible: Bool = true, trusted: Bool = true,
      tracking: Bool = true, age: Double = 0.04
    ) -> Bool {
      session.accept(
        game: game, focused: focus, visible: visible, trusted: trusted, tracking: tracking, age: age)
    }
    precondition(!accepts())
    session.arm(56)
    precondition(accepts())
    precondition(!accepts(77) && session.armed && accepts())
    precondition(!accepts(tracking: false) && session.armed && accepts())
    let left = GestureFrame(["left": true, "seen": false, "ready": false, "mask": 255])
    precondition(left.canArm && left.aim == nil && left.mask == 31)
    precondition(accepts(tracking: left.available != 0))
    let right = GestureFrame(["seen": true, "ready": true, "aim": [0.2, 0.7], "mask": 255])
    precondition(right.canArm && right.aim == [0.2, 0.7] && right.mask == 224)
    precondition(accepts(tracking: right.available != 0))
    let neither = GestureFrame(["ready": false, "mask": 255])
    precondition(!neither.canArm && !accepts(tracking: neither.available != 0))
    for badAim in [[0.0], [1.1, 0], [Double.nan, 0]] {
      let invalid = GestureFrame(["left": true, "seen": true, "ready": true, "aim": badAim, "mask": 255])
      precondition(invalid.aim == nil && invalid.mask == 31)
    }
    var split = ButtonLatch()
    precondition(split.filter(0) == 0)
    let castingAndMoving = 1 | Bindings.move
    precondition(split.filter(castingAndMoving) == castingAndMoving)
    precondition(split.filter(castingAndMoving, available: left.available) == 1)
    precondition(split.filter(castingAndMoving) == 1)
    precondition(split.filter(1) == 1)
    precondition(split.filter(castingAndMoving) == castingAndMoving)
    precondition(split.filter(castingAndMoving, available: right.available) == Bindings.move)
    precondition(split.filter(castingAndMoving) == Bindings.move)
    precondition(split.filter(0, available: 0) == 0)
    precondition(split.filter(castingAndMoving) == 0)
    print("PASS independent casting, aiming, hand loss and separate release before resuming")
    precondition(!accepts(age: 1800) && session.armed && accepts())
    precondition(!accepts(visible: false) && session.armed && accepts())
    precondition(!accepts(trusted: false) && session.armed && accepts())
    precondition(!accepts(77, game: 77) && session.armed)
    session.pause()
    precondition(session.armed && accepts())
    session.stop()
    precondition(!session.armed && !accepts())
    print("PASS manual disarm, pause, resume and game isolation")
    precondition(Bindings.keys == [12, 13, 14, 15, 2, 3])
    precondition(Bindings.move == 64 && Bindings.select == 128)
    var latch = ButtonLatch()
    precondition(latch.filter(255) == 0)
    precondition(latch.filter(0) == 0)
    precondition(latch.filter(16 | 32 | 64) == 112)
    latch.reset()
    precondition(latch.filter(112) == 0)
    precondition(latch.filter(32) == 0)
    precondition(latch.filter(48) == 16)
    print("PASS QWER, D, F and mouse bits, no held inputs on resume")
    let b = Bindings.recall
    precondition(b == 256 && Bindings.recallKey == 11)
    let mouth = GestureFrame(["mouth": true, "ready": true, "mask": 511])
    precondition(mouth.available == b && mouth.mask == b && mouth.aim == nil)
    precondition(GestureFrame(["left": true, "mask": 511]).mask == 31)
    precondition(GestureFrame(["touchscreen": true, "ready": false, "mouth": true,
                               "mask": 511]).available == 0)
    var tap = ButtonLatch()
    precondition(tap.filter(b) == 0)
    precondition(tap.filter(0) == 0)
    precondition(tap.filter(b | 65) == b | 65)
    precondition(tap.filter(b | 65) == 65)
    precondition(tap.filter(b | 65, available: Bindings.leftHand) == 1)
    precondition(tap.filter(b | 65) == 1)
    precondition(tap.filter(0, available: b) == 0)
    precondition(tap.filter(b, available: b) == b)
    tap.reset()
    precondition(tap.filter(b, available: b) == 0)
    print("PASS independent B tap, face loss, calibration and resume")
    let display = CGRect(x: 0, y: 0, width: 1512, height: 982)
    let offset = CGRect(x: -1512, y: 40, width: 1512, height: 982)
    func touch(_ point: [Double], ready: Bool = true) -> GestureFrame {
      GestureFrame(["touchscreen": true, "left": true, "seen": true, "ready": ready,
                    "aim": point, "mask": 255])
    }
    let setup = touch([0, 0], ready: false)
    precondition(!setup.canArm && setup.mask == 0 && setup.cursor(in: display) == nil)
    precondition(touch([0, 0]).cursor(in: offset) == CGPoint(x: -1512, y: 40))
    precondition(touch([1, 1]).cursor(in: offset) == CGPoint(x: -1, y: 1021))
    precondition(touch([1, 0]).cursor(in: display) == CGPoint(x: 1511, y: 0))
    precondition(touch([0, 1]).cursor(in: display) == CGPoint(x: 0, y: 981))
    precondition(touch([0.5, 0.5]).cursor(in: offset) == CGPoint(x: -756.5, y: 530.5))
    precondition(touch([1.1, 0]).cursor(in: display) == nil)
    let legacy = GestureFrame(["seen": true, "ready": true, "aim": [0.0, 1.0]])
    precondition(legacy.cursor(in: display) == CGPoint(x: 5, y: 977))
    print("PASS calibration pause, touchscreen window edges, offsets and legacy margins")
    func window(_ pid: pid_t, _ layer: Int, _ height: Int) -> [String: Any] {
      [
        kCGWindowOwnerPID as String: NSNumber(value: pid),
        kCGWindowLayer as String: NSNumber(value: layer),
        kCGWindowBounds as String: CGRect(x: 0, y: 0, width: 1512, height: height)
          .dictionaryRepresentation,
      ]
    }
    let decorations = Array(repeating: window(56, 0, 33), count: 4)
    let excluded = decorations + [window(77, 1000, 982), window(56, 3, 982)]
    let cases: [(String, [[String: Any]], CGRect?)] = [
      ("other processes and decorations", excluded, nil),
      ("normal match", excluded + [window(56, 0, 982)], display),
      ("full-screen match", excluded + [window(56, 1000, 982)], display),
    ]
    for (label, windows, expected) in cases {
      let actual = matchWindow(windows, games: [56])?.1
      print(actual == expected ? "PASS" : "FAIL", label)
      if actual != expected { exit(1) }
    }
  }
}
