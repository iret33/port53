import Foundation
import Security
import UserNotifications

// Read only the two time fields of an already trusted X.509 leaf.
// Security.framework performs trust evaluation and hostname verification.
private struct DER {
  let bytes: [UInt8]
  var i = 0
  enum Invalid: Error { case encoding }
  mutating func read(_ tag: UInt8? = nil) throws -> DER {
    guard i + 2 <= bytes.count, tag == nil || bytes[i] == tag else { throw Invalid.encoding }
    var length = Int(bytes[i + 1])
    i += 2
    if length >= 128 {
      let n = length - 128
      guard n > 0, n <= 4, i + n <= bytes.count else { throw Invalid.encoding }
      length = 0
      for _ in 0..<n { length = 256 * length + Int(bytes[i]); i += 1 }
    }
    guard i + length <= bytes.count else { throw Invalid.encoding }
    defer { i += length }
    return DER(bytes: Array(bytes[i..<(i + length)]))
  }
  mutating func timestamp() throws -> String {
    guard i < bytes.count else { throw Invalid.encoding }
    let tag = bytes[i]
    var value = String(decoding: try read().bytes, as: UTF8.self)
    if tag == 23, let year = Int(value.prefix(2)), value.count == 13 {
      value = (year < 50 ? "20" : "19") + value
    }
    guard (tag == 23 || tag == 24), value.count == 15 else { throw Invalid.encoding }
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone(secondsFromGMT: 0)
    f.dateFormat = "yyyyMMddHHmmss'Z'"
    guard let date = f.date(from: value) else { throw Invalid.encoding }
    return ISO8601DateFormatter().string(from: date)
  }
}

final class CertificateReader: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  private var result: [String:String] = [:]
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
  func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                  completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    defer { completionHandler(.performDefaultHandling, nil) }
    guard let trust = challenge.protectionSpace.serverTrust, SecTrustEvaluateWithError(trust,nil),
          let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate], let leaf = chain.first else { return }
    do {
      var der = DER(bytes: Array(SecCertificateCopyData(leaf) as Data))
      var cert = try der.read(48)
      var tbs = try cert.read(48)
      if tbs.bytes.first == 160 { _ = try tbs.read() }
      _ = try tbs.read(2)
      _ = try tbs.read(48)
      _ = try tbs.read(48)
      var dates = try tbs.read(48)
      let start = try dates.timestamp()
      let end = try dates.timestamp()
      result = ["subject": SecCertificateCopySubjectSummary(leaf) as String? ?? "Unknown subject",
                "start": start, "end": end]
    } catch { result = [:] }
  }
  func inspect(_ origin: String) async throws -> [String:String] {
    guard let url = URL(string: origin), url.scheme == "https" else { throw URLError(.badURL) }
    let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    var request = URLRequest(url: url, timeoutInterval: 7)
    request.httpMethod = "HEAD"
    _ = try await session.data(for: request)
    guard !result.isEmpty else { throw URLError(.cannotParseResponse) }
    return result
  }
}

func scheduleCheck(_ host: String, _ expiry: String) async throws -> Bool {
  guard let date = ISO8601DateFormatter().date(from: expiry), date.timeIntervalSinceNow > 604801 else { return false }
  let center = UNUserNotificationCenter.current()
  guard try await center.requestAuthorization(options: [.alert, .sound]) else { return false }
  let content = UNMutableNotificationContent()
  content.title = "Check certificate renewal"
  content.body = "Recheck the certificate you inspected in port53. It may already have been renewed."
  let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1,date.timeIntervalSinceNow - 604800), repeats: false)
  try await center.add(UNNotificationRequest(identifier: "port53.tls." + host, content: content, trigger: trigger))
  return true
}
