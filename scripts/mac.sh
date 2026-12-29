#!/bin/bash
# No automatic provisioning or uploads.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname) = Darwin ]] || { echo "Requires macOS and Xcode"; exit 1; }
npm ci
npm run check
npm test
npx expo prebuild --platform ios
case "${1:-simulator}" in
 simulator)
 xcodebuild -workspace ios/port53.xcworkspace -scheme port53 -configuration Release -destination 'generic/platform=iOS Simulator' -derivedDataPath dist/DerivedData CODE_SIGNING_ALLOWED=NO build
 scripts/audit-release.sh dist/DerivedData/Build/Products/Release-iphonesimulator/port53.app
 ;;
 archive)
 [[ "${PORT53_SIGNING_APPROVED:-}" = YES ]] || { echo "First secure owner approval and configure existing port53 signing."; exit 2; }
 : "${PORT53_BUILD_NUMBER:?Set the next unused port53 build number}"
 xcodebuild -workspace ios/port53.xcworkspace -scheme port53 -configuration Release -destination 'generic/platform=iOS' -archivePath "$PWD/dist/port53.xcarchive" DEVELOPMENT_TEAM=8Q42HH66QU CURRENT_PROJECT_VERSION="$PORT53_BUILD_NUMBER" archive
 scripts/audit-release.sh dist/port53.xcarchive/Products/Applications/port53.app
 ;;
 *) echo "Use simulator or archive"; exit 2;;
esac
