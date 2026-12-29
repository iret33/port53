import Foundation

// Thin bridge from the C socket engine (p53net.c) to Swift values.
// The calls block, so they run on their own concurrent queue.

private let sockets = DispatchQueue(
  label: "port53.sockets", qos: .userInitiated, attributes: .concurrent)

func offload<T>(_ work: @escaping () -> T) async -> T {
  await withCheckedContinuation { done in
    sockets.async { done.resume(returning: work()) }
  }
}

func bytes(hex: String) -> [UInt8] {
  let digits = Array(hex.utf8)
  func value(_ c: UInt8) -> UInt8 {
    switch c {
    case 48...57: return c - 48
    case 97...102: return c - 87
    case 65...70: return c - 55
    default: return 0
    }
  }
  return stride(from: 0, to: digits.count - digits.count % 2, by: 2).map {
    value(digits[$0]) << 4 | value(digits[$0 + 1])
  }
}

func hex<S: Sequence>(_ data: S) -> String where S.Element == UInt8 {
  let digits = Array("0123456789abcdef".utf8)
  var out: [UInt8] = []
  for b in data {
    out.append(digits[Int(b >> 4)])
    out.append(digits[Int(b & 15)])
  }
  return String(decoding: out, as: UTF8.self)
}

private func text(_ capacity: Int, _ fill: (UnsafeMutablePointer<CChar>, Int32) -> Int32) -> String {
  var buffer = [CChar](repeating: 0, count: capacity)
  let n = buffer.withUnsafeMutableBufferPointer { fill($0.baseAddress!, Int32(capacity)) }
  return n > 0 ? String(cString: buffer) : ""
}

enum Sockets {
  /// Flat list: state, milliseconds, state, milliseconds…
  static func tcp(_ targets: [String], _ timeout: Int, _ width: Int) async -> [Double] {
    await offload {
      let n = targets.count
      var ms = [Double](repeating: -1, count: max(n, 1))
      var state = [Int32](repeating: 0, count: max(n, 1))
      let done = p53_tcp(
        targets.joined(separator: "\n"), Int32(n), Int32(timeout), Int32(width), &ms, &state)
      guard done > 0 else { return [] }
      return (0..<Int(done)).flatMap { [Double(state[$0]), ms[$0]] }
    }
  }

  static func ping(_ targets: [String], _ timeout: Int, _ sequence: Int) async -> [Double] {
    await offload {
      let n = targets.count
      var ms = [Double](repeating: -2, count: max(n, 1))
      let done = p53_ping(
        targets.joined(separator: "\n"), Int32(n), Int32(timeout), Int32(sequence), &ms)
      return done > 0 ? Array(ms.prefix(Int(done))) : []
    }
  }

  static func udp(_ address: String, _ port: Int, _ request: String, _ timeout: Int) async
    -> [String: Any]
  {
    await offload {
      let payload = bytes(hex: request)
      var reply = [UInt8](repeating: 0, count: 65536)
      var ms = -1.0
      let n = p53_udp(
        address, Int32(port), payload, Int32(payload.count), Int32(timeout), &reply,
        Int32(reply.count), &ms)
      return ["code": Int(n), "ms": ms, "hex": n > 0 ? hex(reply.prefix(Int(n))) : ""]
    }
  }

  static func talk(
    _ address: String, _ port: Int, _ request: String, _ timeout: Int, _ capacity: Int
  ) async -> [String: Any] {
    await offload {
      let payload = bytes(hex: request)
      let room = min(max(capacity, 1), 262_144)
      var reply = [UInt8](repeating: 0, count: room)
      let n = p53_talk(
        address, Int32(port), payload, Int32(payload.count), Int32(timeout), &reply, Int32(room))
      return ["code": Int(n), "hex": n > 0 ? hex(reply.prefix(Int(n))) : ""]
    }
  }

  static func hop(_ address: String, _ ttl: Int, _ probe: Int, _ timeout: Int) async
    -> [String: Any]
  {
    await offload {
      var from = [CChar](repeating: 0, count: 64)
      var ms = -1.0
      let n = p53_hop(address, Int32(ttl), Int32(probe), Int32(timeout), &from, 64, &ms)
      return ["code": Int(n), "ms": ms, "from": String(cString: from)]
    }
  }

  static func interfaces() -> [[String: String]] {
    text(4096) { p53_interfaces($0, $1) }.split(separator: "\n").compactMap { line in
      let part = line.split(separator: " ").map(String.init)
      return part.count == 3 ? ["name": part[0], "address": part[1], "mask": part[2]] : nil
    }
  }

  static func neighbours() -> [String: String] {
    var found: [String: String] = [:]
    for line in text(131_072, { p53_neighbours($0, $1) }).split(separator: "\n") {
      let part = line.split(separator: " ").map(String.init)
      if part.count == 2 { found[part[0]] = part[1] }
    }
    return found
  }
}
