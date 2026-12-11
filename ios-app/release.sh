#!/bin/bash
# Build, sign and upload Firebird Hub to App Store Connect.
#
#   ./release.sh <TEAM_ID>            archive and upload (the account holder runs this)
#   ./release.sh <TEAM_ID> --no-upload  archive and export an .ipa only
#
# Before the first run: Xcode > Settings > Accounts, sign in with the Apple ID that is a member of
# the team, and create the app record in App Store Connect with bundle ID org.fremontasb.firebirdhub.
# TEAM_ID is the 10-character Team ID on developer.apple.com/account (Membership details).
# Each upload needs a new build number; this script uses the date and time, so it always goes up.
set -euo pipefail
cd "$(dirname "$0")"

TEAM="${1:-}"
if [[ ! "$TEAM" =~ ^[A-Z0-9]{10}$ ]]; then
  echo "Usage: ./release.sh <TEAM_ID> [--no-upload]   (TEAM_ID is 10 letters and digits)"; exit 1
fi
DEST="upload"; [[ "${2:-}" == "--no-upload" ]] && DEST="export"
BUILD_NO="$(date +%Y%m%d%H%M)"
OUT="ios/App/build/release-$BUILD_NO"

node build-www.mjs
npx cap sync ios

mkdir -p ios/App/build
cat > "$OUT.ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$DEST</string>
  <key>teamID</key><string>$TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST

xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT.xcarchive" \
  DEVELOPMENT_TEAM="$TEAM" CURRENT_PROJECT_VERSION="$BUILD_NO" -allowProvisioningUpdates archive

xcodebuild -exportArchive -archivePath "$OUT.xcarchive" -exportPath "$OUT" \
  -exportOptionsPlist "$OUT.ExportOptions.plist" -allowProvisioningUpdates

if [[ "$DEST" == "upload" ]]; then
  echo "Uploaded build $BUILD_NO. It shows in App Store Connect > TestFlight after processing (about 10 to 30 minutes)."
else
  echo "Exported to $OUT (build $BUILD_NO). Upload it with the Transporter app."
fi
