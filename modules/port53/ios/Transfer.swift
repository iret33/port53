import Foundation

/// One direction of an ndt7 speed test (Measurement Lab's open protocol):
/// a WebSocket that carries random data for about ten seconds.
/// https://github.com/m-lab/ndt-server/blob/main/spec/ndt7-protocol.md
final class Transfer: @unchecked Sendable {
  typealias Report = ([String: Any]) -> Void
  private let lock = NSLock()
  private var total = 0
  private var last = 0.0
  private var server = ""
  private var stopped = false
  private var socket: URLSessionWebSocketTask?

  private func locked<T>(_ body: () -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    return body()
  }

  func stop() {
    let task = locked { () -> URLSessionWebSocketTask? in
      stopped = true
      return socket
    }
    task?.cancel(with: .goingAway, reason: nil)
  }

  func run(_ address: String, upload: Bool, report: @escaping Report) async throws -> [String: Any] {
    guard let url = URL(string: address), Transfer.allowed(url) else { throw URLError(.badURL) }
    let settings = URLSessionConfiguration.ephemeral
    settings.timeoutIntervalForRequest = 10
    settings.httpAdditionalHeaders = ["User-Agent": "port53/1.1 (iOS network utility)"]
    let opening = Opening()
    let session = URLSession(configuration: settings, delegate: opening, delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    let task = session.webSocketTask(with: url, protocols: ["net.measurementlab.ndt.v7"])
    task.maximumMessageSize = 1 << 24
    if locked({ () -> Bool in socket = task; return stopped }) { throw CancellationError() }
    // The clock starts when the handshake is over, so setup time is not counted.
    do {
      try await opening.wait(seconds: 10) { task.resume() }
    } catch {
      if locked({ stopped }) { throw CancellationError() }
      throw error
    }
    locked { total = 0; last = 0 }
    let start = DispatchTime.now().uptimeNanoseconds
    let elapsed = { Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000 }

    let reader = Task {
      while !Task.isCancelled {
        switch try await task.receive() {
        case .data(let data):
          let now = elapsed()
          self.locked {
            self.total += data.count
            self.last = now
          }
        case .string(let text): self.locked { self.server = text }
        @unknown default: break
        }
      }
    }
    let writer = Task {
      guard upload else { return }
      var size = 1 << 13
      var sent = 0
      var block = Transfer.noise(size)
      while !Task.isCancelled && elapsed() < 10_000 {
        try await task.send(.data(block))
        sent += size
        self.locked { self.total = sent }
        // Larger messages as the link proves fast, as the protocol suggests.
        if size < 1 << 20 && sent >= size * 16 {
          size *= 2
          block = Transfer.noise(size)
        }
      }
    }
    let ticker = Task {
      while !Task.isCancelled {
        try await Task.sleep(nanoseconds: 200_000_000)
        let (bytes, info) = self.locked { (self.total, self.server) }
        report(["bytes": bytes, "ms": elapsed(), "server": info, "upload": upload])
      }
    }
    defer {
      ticker.cancel()
      reader.cancel()
      writer.cancel()
      task.cancel(with: .normalClosure, reason: nil)
    }
    let limit = Task {
      try await Task.sleep(nanoseconds: 13_000_000_000)
      task.cancel(with: .normalClosure, reason: nil)
    }
    defer { limit.cancel() }
    // The server ends a download. An upload ends on our clock.
    if upload { _ = try? await writer.value } else { _ = try? await reader.value }
    let (bytes, info, cancelled, lastData) = locked { (total, server, stopped, last) }
    if cancelled { throw CancellationError() }
    // A download is timed to its last data, not to the server's close.
    let ms = upload ? elapsed() : lastData
    guard bytes > 0, ms > 1000 else { throw URLError(.networkConnectionLost) }
    return ["bytes": bytes, "ms": ms, "server": info, "upload": upload]
  }

  /// Only secure Measurement Lab style addresses. The speed lab harness, built
  /// with PORT53_SPEED_LAB (never set by the app), may also use plain loopback.
  static func allowed(_ url: URL) -> Bool {
    if url.scheme == "wss" { return true }
    #if PORT53_SPEED_LAB
      return url.scheme == "ws" && url.host == "127.0.0.1"
    #else
      return false
    #endif
  }

  private static func noise(_ size: Int) -> Data {
    var data = Data(count: size)
    _ = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, size, $0.baseAddress!) }
    return data
  }
}

/// Waits for the WebSocket handshake: open, failure or time out, whichever
/// comes first. The waiter is resumed once only.
final class Opening: NSObject, URLSessionWebSocketDelegate, @unchecked Sendable {
  private let lock = NSLock()
  private var waiter: CheckedContinuation<Void, Error>?
  private var outcome: Result<Void, Error>?

  func wait(seconds: Double, then begin: () -> Void) async throws {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
      lock.lock()
      if let outcome {
        lock.unlock()
        done.resume(with: outcome)
        return
      }
      waiter = done
      lock.unlock()
      DispatchQueue.global().asyncAfter(deadline: .now() + seconds) { [weak self] in
        self?.finish(.failure(URLError(.timedOut)))
      }
      begin()
    }
  }

  private func finish(_ result: Result<Void, Error>) {
    lock.lock()
    guard outcome == nil else {
      lock.unlock()
      return
    }
    outcome = result
    let done = waiter
    waiter = nil
    lock.unlock()
    done?.resume(with: result)
  }

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didOpenWithProtocol chosen: String?
  ) {
    finish(.success(()))
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    finish(.failure(error ?? URLError(.networkConnectionLost)))
  }
}

/// DNS over HTTPS (RFC 8484). All queries share one connection, so the first
/// time includes the secure handshake and the rest show the resolver itself.
func askOverHTTPS(_ address: String, _ queries: [String], _ timeout: Int) async -> [[String: Any]] {
  guard let url = URL(string: address), url.scheme == "https" else { return [] }
  let settings = URLSessionConfiguration.ephemeral
  settings.timeoutIntervalForRequest = Double(timeout) / 1000
  let session = URLSession(configuration: settings)
  defer { session.invalidateAndCancel() }
  var answers: [[String: Any]] = []
  for query in queries {
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.httpBody = Data(bytes(hex: query))
    request.setValue("application/dns-message", forHTTPHeaderField: "Content-Type")
    request.setValue("application/dns-message", forHTTPHeaderField: "Accept")
    let start = DispatchTime.now().uptimeNanoseconds
    do {
      let (data, response) = try await session.data(for: request)
      let ms = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      answers.append(["code": status, "ms": ms, "hex": status == 200 ? hex(data.prefix(65536)) : ""])
    } catch {
      answers.append(["code": 0, "ms": -1.0, "hex": ""])
      if answers.count == 1 { break }
    }
  }
  return answers
}
