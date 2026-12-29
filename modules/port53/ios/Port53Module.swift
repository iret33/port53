import ExpoModulesCore
import Network
import StoreKit
import Darwin
import UIKit

private let productID = "port53.pro.lifetime"

private func problem(_ message: String) -> NSError {
  NSError(domain: "port53", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private func addresses(_ host: String?) throws -> [String] {
  var values = Set<String>()
  func add(_ ptr: UnsafeMutablePointer<sockaddr>?, _ prefix: String) {
    guard let p = ptr, [AF_INET, AF_INET6].contains(Int32(p.pointee.sa_family)) else { return }
    var buf = [CChar](repeating: 0, count: Int(NI_MAXHOST))
    if getnameinfo(p, socklen_t(p.pointee.sa_len), &buf, socklen_t(buf.count), nil, 0, NI_NUMERICHOST) == 0 {
      values.insert(prefix + String(cString: buf))
    }
  }
  if let host = host {
    var head: UnsafeMutablePointer<addrinfo>?
    guard getaddrinfo(host, nil, nil, &head) == 0, let first = head else { throw problem("Could not resolve host") }
    defer { freeaddrinfo(first) }
    while let entry = head {
      add(entry.pointee.ai_addr, "")
      head = entry.pointee.ai_next
    }
  } else {
    var head: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&head) == 0, let first = head else { throw problem("Interface lookup failed") }
    defer { freeifaddrs(first) }
    while let entry = head {
      let item = entry.pointee
      if item.ifa_flags & UInt32(IFF_LOOPBACK) == 0 && item.ifa_flags & UInt32(IFF_UP) != 0 {
        add(item.ifa_addr, String(cString: item.ifa_name) + "  ")
      }
      head = item.ifa_next
    }
  }
  return values.sorted()
}

private func entitlement() async -> String? {
#if DEBUG && targetEnvironment(simulator)
  if ProcessInfo.processInfo.arguments.contains("-Port53SimulatorPro") { return productID }
#endif
  for await result in Transaction.currentEntitlements {
    if case let .verified(tx) = result, tx.productID == productID, tx.revocationDate == nil {
      return tx.productID
    }
  }
  return nil
}

public class Port53Module: Module {
  private let path = NWPathMonitor()
  private var listener: Task<Void, Never>?
  private var transfer: Transfer?

  public func definition() -> ModuleDefinition {
    Name("Port53")
    Events("onTransfer")
    OnCreate {
      self.path.start(queue: .global(qos: .utility))
      self.listener = Task {
        for await update in Transaction.updates {
          if case let .verified(tx) = update, tx.productID == productID {
            await tx.finish()
          }
        }
      }
    }
    OnDestroy {
      self.path.cancel()
      self.listener?.cancel()
      self.transfer?.stop()
    }
    AsyncFunction("interfaces") { () throws -> [String] in
      try addresses(nil)
    }
    AsyncFunction("network") { () -> [String: Any] in
      let now = self.path.currentPath
      let gateways = now.gateways.compactMap { gateway -> String? in
        guard case .hostPort(let host, _) = gateway else { return nil }
        switch host {
        case .ipv4(let address): return String("\(address)".split(separator: "%")[0])
        case .ipv6(let address): return "\(address)"
        default: return nil
        }
      }
      return [
        "interfaces": Sockets.interfaces(),
        "gateways": gateways,
        "online": now.status == .satisfied,
        "wifi": now.usesInterfaceType(.wifi),
        "wired": now.usesInterfaceType(.wiredEthernet),
        "cellular": now.usesInterfaceType(.cellular),
        "vpn": now.usesInterfaceType(.other),
        "expensive": now.isExpensive,
        "lowData": now.isConstrained,
      ]
    }
    AsyncFunction("tcp") { (targets: [String], timeout: Int, width: Int) async -> [Double] in
      await Sockets.tcp(targets, timeout, width)
    }
    AsyncFunction("ping") { (targets: [String], timeout: Int, sequence: Int) async -> [Double] in
      await Sockets.ping(targets, timeout, sequence)
    }
    AsyncFunction("udp") { (address: String, port: Int, request: String, timeout: Int) async -> [String: Any] in
      await Sockets.udp(address, port, request, timeout)
    }
    AsyncFunction("talk") { (address: String, port: Int, request: String, timeout: Int, capacity: Int) async -> [String: Any] in
      await Sockets.talk(address, port, request, timeout, capacity)
    }
    AsyncFunction("hop") { (address: String, ttl: Int, probe: Int, timeout: Int) async -> [String: Any] in
      await Sockets.hop(address, ttl, probe, timeout)
    }
    AsyncFunction("neighbours") { () -> [String: String] in Sockets.neighbours() }
    AsyncFunction("access") { () async -> Bool in await LocalAccess().check() }
    AsyncFunction("discover") { (types: [String], seconds: Double) async -> [String: Any] in
      await BonjourScan().run(types, seconds: min(max(seconds, 1), 15))
    }
    AsyncFunction("doh") { (url: String, queries: [String], timeout: Int) async -> [[String: Any]] in
      await askOverHTTPS(url, queries, timeout)
    }
    AsyncFunction("transfer") { (url: String, upload: Bool) async throws -> [String: Any] in
      let transfer = Transfer()
      self.transfer?.stop()
      self.transfer = transfer
      return try await transfer.run(url, upload: upload) { [weak self] progress in
        self?.sendEvent("onTransfer", progress)
      }
    }
    Function("stopTransfer") { () -> Void in self.transfer?.stop() }
    AsyncFunction("dnsStatus") { () async -> [String: Any] in await DeviceDNS.status() }
    AsyncFunction("dnsApply") { (name: String, url: String, servers: [String]) async throws -> Void in
      try await DeviceDNS.apply(name, url, servers)
    }
    AsyncFunction("dnsRemove") { () async throws -> Void in try await DeviceDNS.remove() }
    AsyncFunction("copy") { (text: String) -> Void in UIPasteboard.general.string = text }
      .runOnQueue(.main)
    AsyncFunction("awake") { (on: Bool) -> Void in UIApplication.shared.isIdleTimerDisabled = on }
      .runOnQueue(.main)
    AsyncFunction("resolve") { (host: String) async throws -> [String] in
      try await Task.detached(priority: .utility) { try addresses(host) }.value
    }
    AsyncFunction("wake") { (ip: String, mac: String, promise: Promise) in
      let parts = mac.split(separator: ":")
      let bytes = parts.compactMap { UInt8($0, radix: 16) }
      guard bytes.count == 6, parts.count == 6, let address = IPv4Address(ip) else {
        promise.reject("ERR_ADDRESS", "Invalid IPv4 or MAC address"); return
      }
      var packet = Data(repeating: 255, count: 6)
      for _ in 0..<16 { packet.append(contentsOf: bytes) }
      let conn = NWConnection(host: .ipv4(address), port: 9, using: .udp)
      let queue = DispatchQueue(label: "port53.wake")
      conn.start(queue: queue)
      conn.send(content: packet, completion: .contentProcessed { error in
        if let error = error { promise.reject("ERR_SEND", error.localizedDescription) }
        else { promise.resolve(true) }
        conn.cancel()
      })
      queue.asyncAfter(deadline: .now() + 5) { conn.cancel() }
    }
    AsyncFunction("certificate") { (url: String) async throws -> [String:String] in
      try await CertificateReader().inspect(url)
    }
    AsyncFunction("remind") { (host: String, expiry: String) async throws -> Bool in
      try await scheduleCheck(host, expiry)
    }
    AsyncFunction("owned") { () async -> String? in await entitlement() }
    AsyncFunction("restore") { () async throws -> String? in
      try await AppStore.sync()
      return await entitlement()
    }
    AsyncFunction("buy") { () async throws -> String? in
      guard let product = try await Product.products(for: [productID]).first else {
        throw problem("Lifetime purchase unavailable")
      }
      switch try await product.purchase() {
      case .success(.verified(let tx)):
        guard tx.productID == productID, tx.revocationDate == nil else { throw problem("Invalid purchase") }
        await tx.finish()
        return await entitlement()
      case .pending: throw problem("Purchase pending approval")
      case .userCancelled: throw problem("Purchase cancelled")
      default: throw problem("Purchase could not be verified")
      }
    }
  }
}
