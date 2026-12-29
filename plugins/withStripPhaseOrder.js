// expo-dev-launcher adds a Release script phase that removes _expo._tcp from the
// built Info.plist, but declares no inputs, so Xcode may run it before
// ProcessInfoPlistFile and the key survives (seen on incremental Release builds).
// Declaring the processed plist as an input and a stamp as output forces ordering.
const { withXcodeProject } = require("expo/config-plugins");
const NAME = "[Expo Dev Launcher] Strip Local Network Keys for Release";
module.exports = (config) =>
  withXcodeProject(config, (config) => {
    const phases = config.modResults.hash.project.objects.PBXShellScriptBuildPhase || {};
    let found = false;
    for (const [key, phase] of Object.entries(phases)) {
      if (key.endsWith("_comment") || typeof phase !== "object") continue;
      if (phase.name !== `"${NAME}"` && phase.name !== NAME) continue;
      phase.inputPaths = ['"$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)"'];
      phase.outputPaths = ['"$(DERIVED_FILE_DIR)/port53-strip-local-network.stamp"'];
      if (!String(phase.shellScript).includes("port53-strip-local-network.stamp"))
        phase.shellScript = String(phase.shellScript).replace(/"$/, '\\ntouch \\"${DERIVED_FILE_DIR}/port53-strip-local-network.stamp\\"\\n"');
      found = true;
    }
    if (!found) throw new Error("port53: dev-launcher strip phase not found; check expo-dev-launcher");
    return config;
  });
