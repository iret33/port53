import Foundation
import NetworkExtension

/// Encrypted DNS for the whole device. Works only in a build signed with the
/// Network Extensions "DNS Settings" capability (see plugins/withCapabilities.js).
/// iOS then asks the person to switch it on in Settings, and they can switch it
/// off there at any time.
enum DeviceDNS {
  static var available: Bool {
    Bundle.main.object(forInfoDictionaryKey: "Port53DNSSettings") as? Bool ?? false
  }

  private static func load() async throws -> NEDNSSettingsManager {
    let manager = NEDNSSettingsManager.shared()
    try await manager.loadFromPreferences()
    return manager
  }

  static func status() async -> [String: Any] {
    guard available, let manager = try? await load() else {
      return ["available": false, "installed": false, "enabled": false, "url": ""]
    }
    let current = manager.dnsSettings as? NEDNSOverHTTPSSettings
    return [
      "available": true, "installed": manager.dnsSettings != nil, "enabled": manager.isEnabled,
      "url": current?.serverURL?.absoluteString ?? "",
    ]
  }

  static func apply(_ name: String, _ address: String, _ servers: [String]) async throws {
    guard available else { throw URLError(.noPermissionsToReadFile) }
    guard let url = URL(string: address), url.scheme == "https" else { throw URLError(.badURL) }
    let manager = try await load()
    let settings = NEDNSOverHTTPSSettings(servers: servers)
    settings.serverURL = url
    manager.dnsSettings = settings
    manager.localizedDescription = "port53 · " + name
    try await manager.saveToPreferences()
  }

  static func remove() async throws {
    guard available else { return }
    let manager = try await load()
    if manager.dnsSettings != nil { try await manager.removeFromPreferences() }
  }
}
