#!/usr/bin/env bash
# Produce an iPhone/iPad device archive. Set NEEJEE_APPLE_TEAM_ID for local signing.
set -euo pipefail
mobile_dir=$(cd "$(dirname "$0")/.." && pwd)
ios_dir="$mobile_dir/ios"
app_id=${NEEJEE_APP_ID:-com.neejee.mobile}
build_number=${NEEJEE_BUILD_NUMBER:-1}
version=${NEEJEE_VERSION:-1.0}
if [[ ! "$app_id" =~ ^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z][a-zA-Z0-9-]*)+$ || "$app_id" == *.preview ]]; then
    echo 'A production Apple bundle ID is required.' >&2
    exit 2
fi
if [[ ! "$build_number" =~ ^[1-9][0-9]*$ || ! "$version" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]]; then
    echo 'Supply a positive build number and numeric release version.' >&2
    exit 2
fi
sdk_version=$(xcrun --sdk iphoneos --show-sdk-version)
if (( ${sdk_version%%.*} < 26 )); then
    echo "App Store Connect requires iOS SDK 26 or later. Selected SDK: $sdk_version" >&2
    exit 1
fi
bash "$ios_dir/prepare-artwork.sh"
: > "$ios_dir/Neejee/review-hosts.txt"
signing=(CODE_SIGNING_ALLOWED=NO)
if [[ -n "${NEEJEE_APPLE_TEAM_ID:-}" ]]; then
    signing=("DEVELOPMENT_TEAM=$NEEJEE_APPLE_TEAM_ID" CODE_SIGN_STYLE=Automatic)
fi
archive="$mobile_dir/build/Neejee.xcarchive"
xcodebuild -project "$ios_dir/Neejee.xcodeproj" -scheme Neejee -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$archive" \
    "PRODUCT_BUNDLE_IDENTIFIER=$app_id" "CURRENT_PROJECT_VERSION=$build_number" \
    "MARKETING_VERSION=$version" "${signing[@]}" archive
app="$archive/Products/Applications/Neejee.app"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")" = "$app_id"
test "$(/usr/libexec/PlistBuddy -c 'Print DTPlatformName' "$app/Info.plist")" = iphoneos
test -f "$app/review-hosts.txt" && test ! -s "$app/review-hosts.txt"
python3 - "$app" <<'PY'
import pathlib
import plistlib
import sys

bundle = pathlib.Path(sys.argv[1])
with (bundle / "Info.plist").open("rb") as fp:
    info = plistlib.load(fp)
sdk = info["DTSDKName"]
if not sdk.startswith("iphoneos") or int(sdk[len("iphoneos"):].split(".")[0]) < 26 or int(info["DTXcode"]) < 2600:
    raise SystemExit(f"Archive uses an unsupported Apple toolchain: {sdk}, Xcode {info['DTXcode']}")
with (bundle / "PrivacyInfo.xcprivacy").open("rb") as fp:
    manifest = plistlib.load(fp)
if not any(
    api["NSPrivacyAccessedAPIType"] == "NSPrivacyAccessedAPICategoryUserDefaults"
    and "CA92.1" in api["NSPrivacyAccessedAPITypeReasons"]
    for api in manifest.get("NSPrivacyAccessedAPITypes", [])
):
    raise SystemExit("Archive is missing the app-local preferences declaration")
print(f"Verified device archive with {sdk}, Xcode {info['DTXcode']} and its privacy manifest")
PY
