#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
npm run check
npm test
npx expo-doctor@latest
npx expo prebuild --platform ios --no-install
npx expo-modules-autolinking resolve --platform apple --json > /tmp/port53-modules.json
grep -q Port53Module /tmp/port53-modules.json
python3 - <<'PY'
import json,plistlib
info=plistlib.load(open('ios/port53/Info.plist','rb'))
assert info['NSLocalNetworkUsageDescription']
assert set(info['NSBonjourServices'])-{'_expo._tcp'}==set(json.load(open('app.json'))['expo']['ios']['infoPlist']['NSBonjourServices'])
assert not info['NSAppTransportSecurity']['NSAllowsArbitraryLoads']
privacy=plistlib.load(open('ios/port53/PrivacyInfo.xcprivacy','rb'))
assert privacy['NSPrivacyTracking']==False
assert 'NSLocationWhenInUseUsageDescription' not in info
print('Verified generated privacy and local network declarations')
PY
npx expo export -p ios --max-workers 3 --output-dir dist/ios
if grep -raFq 'Port53SimulatorPro' dist/ios; then exit 1; fi
npx expo export -p web --max-workers 3 --output-dir dist/web
