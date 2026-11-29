#!/usr/bin/env bash
set -euo pipefail
mobile_dir=$(cd "$(dirname "$0")/.." && pwd)
repo_dir=$(cd "$mobile_dir/.." && pwd)
ios_dir="$mobile_dir/ios"
resources="$ios_dir/Neejee/Assets.xcassets"
cp "$mobile_dir/wordmark.png" "$resources/Wordmark.imageset/wordmark.png"
sips -s format jpeg "$repo_dir/public/brand/surkh-campaign/portrait-768.webp" --out "$resources/Surkh.imageset/surkh.jpg" >/dev/null
sips -z 1024 1024 -s format png "$repo_dir/public/brand/identity/icon-512.png" --out "$resources/AppIcon.appiconset/icon.png" >/dev/null
