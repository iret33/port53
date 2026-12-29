import Foundation
import Network
import UIKit

private func denied(_ error: NWError) -> Bool {
  if case .dns(let code) = error { return code == -65570 }  // kDNSServiceErr_PolicyDenied
  return false
}

/// Asks for Local Network access the only way iOS offers: by using it.
/// Returns false when access is off. While Apple's alert is on screen the app
/// is inactive, so the answer is awaited for up to a minute.
final class LocalAccess: @unchecked Sendable {
  private let queue = DispatchQueue(label: "port53.access")
  private var refused = false
  private var ready = false

  func check() async -> Bool {
    let browser = NWBrowser(for: .bonjour(type: "_http._tcp", domain: "local."), using: .tcp)
    browser.stateUpdateHandler = { [self] state in
      switch state {
      case .ready: ready = true; refused = false
      case .waiting(let e), .failed(let e): refused = denied(e)
      default: break
      }
    }
    browser.start(queue: queue)
    defer { browser.cancel() }
    // The first state is "ready" whatever the setting is, so let it settle.
    var calm = 0
    for _ in 0..<240 {
      try? await Task.sleep(nanoseconds: 250_000_000)
      let active = await MainActor.run { UIApplication.shared.applicationState == .active }
      calm = active ? calm + 1 : 0
      let (yes, no) = queue.sync { (ready, refused) }
      if calm >= 4 && yes && !no { return true }
      if calm >= 8 { return !no }
    }
    return !queue.sync { refused }
  }
}

/// Browses the service types declared in Info.plist and finds each service's
/// IPv4 address by opening, then closing, a connection to it.
final class BonjourScan: @unchecked Sendable {
  private let queue = DispatchQueue(label: "port53.bonjour")
  private var found: [String: [String: Any]] = [:]
  private var links: [NWConnection] = []
  private var refused = false

  private func resolve(_ endpoint: NWEndpoint, _ id: String) {
    guard links.count < 80 else { return }
    let parameters = NWParameters.tcp
    if let ip = parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options {
      ip.version = .v4
    }
    let link = NWConnection(to: endpoint, using: parameters)
    links.append(link)
    link.stateUpdateHandler = { [self] state in
      switch state {
      case .ready:
        if case .hostPort(let host, let port)? = link.currentPath?.remoteEndpoint,
          case .ipv4(let address) = host
        {
          let plain = String("\(address)".split(separator: "%")[0])
          found[id]?["address"] = plain
          found[id]?["port"] = Int(port.rawValue)
        }
        link.cancel()
      case .failed, .waiting: link.cancel()
      default: break
      }
    }
    link.start(queue: queue)
  }

  func run(_ types: [String], seconds: Double) async -> [String: Any] {
    let browsers = types.map { type -> NWBrowser in
      let browser = NWBrowser(
        for: .bonjourWithTXTRecord(type: type, domain: "local."), using: .tcp)
      browser.stateUpdateHandler = { [self] state in
        if case .waiting(let e) = state, denied(e) { refused = true }
        if case .ready = state { refused = false }
      }
      browser.browseResultsChangedHandler = { [self] results, _ in
        for result in results {
          guard case .service(let name, let type, _, _) = result.endpoint else { continue }
          let id = type + "\u{0}" + name
          if found[id] != nil { continue }
          var txt: [String: String] = [:]
          if case .bonjour(let record) = result.metadata {
            for (key, value) in record.dictionary.prefix(24) { txt[key] = String(value.prefix(120)) }
          }
          found[id] = ["name": name, "type": type, "txt": txt]
          resolve(result.endpoint, id)
        }
      }
      return browser
    }
    browsers.forEach { $0.start(queue: queue) }
    try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
    return queue.sync {
      browsers.forEach { $0.cancel() }
      links.forEach { $0.cancel() }
      return ["denied": refused && found.isEmpty, "services": Array(found.values)]
    }
  }
}
