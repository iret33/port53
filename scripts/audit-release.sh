#!/bin/bash
set -euo pipefail
app="$(cd "${1:?Pass path to Release port53.app}" && pwd)"
cd "$(dirname "$0")/.."
test -f "$app/Info.plist"
test -f "$app/port53"
if LC_ALL=C grep -aFrq 'Port53SimulatorPro' "$app"; then echo "Debug marker found"; exit 1; fi
python3 - "$app" <<'PY'
import json,plistlib,sys,pathlib,os
app=pathlib.Path(sys.argv[1])
info=plistlib.load(open(app/'Info.plist','rb'))
assert info['CFBundleIdentifier']=='app.port53.mobile'
assert set(info['NSBonjourServices'])==set(json.load(open('app.json'))['expo']['ios']['infoPlist']['NSBonjourServices'])
assert info['NSLocalNetworkUsageDescription']
assert (app/'PrivacyInfo.xcprivacy').exists()
if os.getenv('PORT53_BUILD_NUMBER'):
 assert str(info['CFBundleVersion'])==os.environ['PORT53_BUILD_NUMBER'], 'Update ios.buildNumber and rebuild'
print('Release checks passed',info['CFBundleVersion'])
PY
