#!/usr/bin/env bash
# Build the production Play bundle for the live storefront.
set -euo pipefail
mobile_dir=$(cd "$(dirname "$0")/.." && pwd)
repo_dir=$(cd "$mobile_dir/.." && pwd)
input="$mobile_dir/build/android-store/input"
output="$mobile_dir/build/Neejee-Android-unsigned.aab"
app_id=${NEEJEE_APP_ID:-com.neejee.mobile}
build_number=${NEEJEE_BUILD_NUMBER:-2}
version=${NEEJEE_VERSION:-1.0.1}
if [[ ! "$app_id" =~ ^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$ || "$app_id" == *.preview ]]; then
    echo 'A production Android application ID is required.' >&2
    exit 2
fi
if [[ ! "$build_number" =~ ^[1-9][0-9]{0,9}$ || "$build_number" -gt 2100000000 || ! "$version" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]]; then
    echo 'Supply a positive Play version code and numeric release version.' >&2
    exit 2
fi
mkdir -p "$input/res/drawable-nodpi"
cp "$repo_dir/public/brand/identity/icon-512.png" "$input/res/drawable-nodpi/app_icon.png"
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
    for name in ('BundleConfig.pb', 'base/manifest/AndroidManifest.xml', 'base/dex/classes.dex', 'base/resources.pb'):
        if not bundle.read(name):
            raise SystemExit(f'Empty bundle entry: {name}')
    if 'base/assets/review-hosts.txt' in bundle.namelist():
        raise SystemExit('Unexpected storefront override in release bundle')
PY
