#!/bin/bash
# Rebuild the web bundle and the iOS app for the Simulator. FH_DEBUG=1 ./sim.sh adds the on-screen error box.
set -e
cd "$(dirname "$0")"
node build-www.mjs
npx cap sync ios >/dev/null
cd ios/App
xcodebuild -project App.xcodeproj -scheme App -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/dd build CODE_SIGNING_ALLOWED=NO > build/sim.log 2>&1 || { grep -E "error:" build/sim.log | head; exit 1; }
echo "$(pwd)/build/dd/Build/Products/Debug-iphonesimulator/App.app"
