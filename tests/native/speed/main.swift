// Runs the app's real Transfer.swift against tests/native/speed/server.mjs.
// Built by scripts/speed-lab.sh with -D PORT53_SPEED_LAB, which the app never sets.
import Foundation

let port = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "0"
let base = "ws://127.0.0.1:\(port)/ndt/v7/"
var failures = 0

func check(_ ok: Bool, _ what: String) {
  print((ok ? "  pass  " : "  FAIL  ") + what)
  if !ok { failures += 1 }
}
func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1_000_000 }
func tcpInfo(_ text: Any?) -> [String: Any]? {
  guard let s = text as? String, let d = s.data(using: .utf8),
    let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any]
  else { return nil }
  return o["TCPInfo"] as? [String: Any]
}
final class Counter: @unchecked Sendable {
  private let lock = NSLock()
  private var n = 0
  func add() { lock.lock(); n += 1; lock.unlock() }
  var value: Int { lock.lock(); defer { lock.unlock() }; return n }
}

print("download")
do {
  let reports = Counter()
  let began = now()
  let r = try await Transfer().run(base + "download", upload: false) { _ in reports.add() }
  let wall = now() - began
  let bytes = r["bytes"] as? Int ?? 0, ms = r["ms"] as? Double ?? 0
  print(String(format: "  %.1f MB in %.0f ms (%.0f Mbit/s), call took %.0f ms, %d reports",
    Double(bytes) / 1e6, ms, Double(bytes) * 8 / ms / 1000, wall, reports.value))
  check(bytes > 10_000_000, "received real data")
  check(ms > 9_000 && ms < 10_600, "timed to the last data, about 10 s")
  check(wall - ms > 1_000, "the server's late close is left out of the time")
  check(reports.value >= 30, "progress reported while running")
  check(tcpInfo(r["server"]) != nil, "server measurement kept")
} catch {
  check(false, "download threw \(error)")
}

print("upload")
do {
  let r = try await Transfer().run(base + "upload", upload: true) { _ in }
  let bytes = r["bytes"] as? Int ?? 0, ms = r["ms"] as? Double ?? 0
  let got = tcpInfo(r["server"])?["BytesReceived"] as? Int ?? 0
  print(String(format: "  sent %.1f MB in %.0f ms, server counted %.1f MB",
    Double(bytes) / 1e6, ms, Double(got) / 1e6))
  check(bytes > 1_000_000, "sent real data")
  check(ms > 9_900 && ms < 11_000, "ended on our clock after about 10 s")
  check(got > 0 && got <= bytes, "server's count is positive and not above what was sent")
} catch {
  check(false, "upload threw \(error)")
}

print("stop")
do {
  let t = Transfer()
  let stopAt = Task {
    try await Task.sleep(nanoseconds: 2_000_000_000)
    let at = now()
    t.stop()
    return at
  }
  do {
    _ = try await t.run(base + "download", upload: false) { _ in }
    check(false, "stop: run finished instead of stopping")
  } catch is CancellationError {
    let lag = now() - (try await stopAt.value)
    print(String(format: "  stopped %.0f ms after stop()", lag))
    check(lag < 1_000, "stop ends the run promptly with CancellationError")
  } catch {
    check(false, "stop threw \(error) instead of CancellationError")
  }
}

print("stop before open")
do {
  let t = Transfer()
  t.stop()
  do {
    _ = try await t.run(base + "download", upload: false) { _ in }
    check(false, "ran although stopped")
  } catch is CancellationError {
    check(true, "a stopped transfer does not start")
  } catch { check(false, "threw \(error)") }
}

print("refused handshake")
do {
  let began = now()
  do {
    _ = try await Transfer().run("ws://127.0.0.1:\(port)/nothing", upload: false) { _ in }
    check(false, "refused handshake succeeded")
  } catch {
    let took = now() - began
    print(String(format: "  failed after %.0f ms: %@", took, "\(error)"))
    check(took < 3_000, "failure comes from the handshake, not the 10 s time out")
  }
}

print("addresses")
do {
  _ = try await Transfer().run("ws://example.com/ndt/v7/download", upload: false) { _ in }
  check(false, "plain ws to another host was allowed")
} catch {
  check((error as? URLError)?.code == .badURL, "plain ws is refused except on 127.0.0.1")
}

print(failures == 0 ? "speed lab: all passed" : "speed lab: \(failures) failed")
exit(failures == 0 ? 0 : 1)
