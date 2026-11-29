#!/usr/bin/env bash
# Build an unsigned Play bundle from the same sources as the test APK.
set -euo pipefail
mobile_dir=$(cd "$(dirname "$0")/.." && pwd)
repo_dir=$(cd "$mobile_dir/.." && pwd)
input="$mobile_dir/build/android-store/input"
output="$mobile_dir/build/Neejee-Android-unsigned.aab"
app_id=${NEEJEE_APP_ID:-com.neejee.mobile}
build_number=${NEEJEE_BUILD_NUMBER:-1}
version=${NEEJEE_VERSION:-1.0}
if [[ ! "$app_id" =~ ^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$ || "$app_id" == *.preview ]]; then
    echo 'A production Android application ID is required.' >&2
    exit 2
fi
if [[ ! "$build_number" =~ ^[1-9][0-9]{0,9}$ || "$build_number" -gt 2100000000 || ! "$version" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]]; then
    echo 'Supply a positive Play version code and numeric release version.' >&2
    exit 2
fi
mkdir -p "$input/assets" "$input/res/drawable-nodpi"
cp "$mobile_dir/wordmark.png" "$input/assets/wordmark.png"
cp "$repo_dir/public/brand/surkh-campaign/portrait-768.webp" "$input/assets/surkh.webp"
cp "$repo_dir/public/brand/identity/icon-512.png" "$input/res/drawable-nodpi/app_icon.png"
printf '\n' > "$input/assets/review-hosts.txt"
python3 - "$mobile_dir/android/AndroidManifest.xml" "$input/AndroidManifest.xml" <<'PY'
import sys
import xml.etree.ElementTree as ET
android = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', android)
manifest = ET.parse(sys.argv[1])
root = manifest.getroot()
# Gradle sets the identity, versions and SDK levels separately for distribution.
for key in ('package', f'{{{android}}}versionCode', f'{{{android}}}versionName'):
    del root.attrib[key]
root.remove(root.find('uses-sdk'))
manifest.write(sys.argv[2], encoding='utf-8', xml_declaration=True)
PY
gradle -p "$mobile_dir/android/distribution" --console=plain \
    "-PneejeeApplicationId=$app_id" "-PneejeeBuildNumber=$build_number" "-PneejeeVersion=$version" testReleaseUnitTest bundleRelease
bundles=("$mobile_dir/build/android-store/gradle/outputs/bundle/release/"*.aab)
if [[ ${#bundles[@]} -ne 1 || ! -s "${bundles[0]}" ]]; then
    echo "Expected one Gradle release bundle." >&2
    exit 1
fi
cp "${bundles[0]}" "$output"
python3 - "$output" <<'PY'
import sys
from zipfile import ZipFile
with ZipFile(sys.argv[1]) as bundle:
    for name in ('BundleConfig.pb', 'base/manifest/AndroidManifest.xml', 'base/dex/classes.dex', 'base/assets/wordmark.png'):
        if not bundle.read(name):
            raise SystemExit(f'Empty bundle entry: {name}')
    if bundle.read('base/assets/review-hosts.txt').strip():
        raise SystemExit('Unexpected storefront override in release bundle')
PY
