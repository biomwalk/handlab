import Cocoa

// The caller supplies only on-screen windows and the verified game processes.
func matchWindow(_ windows: [[String: Any]], games: Set<pid_t>) -> (pid_t, CGRect)? {
  // League uses layer 1000 for full-screen matches on macOS.
  for item in windows {
    guard let pid = item[kCGWindowOwnerPID as String] as? pid_t, games.contains(pid),
      let layer = item[kCGWindowLayer as String] as? Int, layer == 0 || layer == 1000,
      let bounds = item[kCGWindowBounds as String] as? NSDictionary,
      let rect = CGRect(dictionaryRepresentation: bounds), rect.width > 500, rect.height > 300
    else { continue }
    return (pid, rect)
  }
  return nil
}
