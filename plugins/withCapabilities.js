// Two optional Apple capabilities. Both are off. Turning one on changes the app
// identifier in the owner's Apple account and needs a new provisioning profile, so
// it waits for the owner's approval.
//
// dnsSettings: Network Extensions, "DNS Settings". One tap sets an encrypted or
//   ad-blocking DNS for the whole device. The person still confirms in Settings.
// topology: Network Topology Observation. On iOS 27 it lets the scan read the
//   hardware addresses of devices nearby. Needs Xcode 27 to sign.
const { withEntitlementsPlist, withInfoPlist } = require("expo/config-plugins");
const LIST = "com.apple.developer.networking.networkextension";
const TOPOLOGY = "com.apple.developer.networking.topology-observation";
module.exports = (config, { dnsSettings = false, topology = false } = {}) => {
  config = withEntitlementsPlist(config, (c) => {
    if (dnsSettings)
      c.modResults[LIST] = [
        ...new Set([...(c.modResults[LIST] ?? []), "dns-settings"]),
      ];
    if (topology) c.modResults[TOPOLOGY] = true;
    return c;
  });
  return withInfoPlist(config, (c) => {
    c.modResults.Port53DNSSettings = dnsSettings;
    return c;
  });
};
