#!/usr/bin/env bash
# macOS, Xcode 16+ with the iOS SDK. Test target covers iPhone and iPad.
set -euo pipefail
mobile_dir=$(cd "$(dirname "$0")/.." && pwd)
repo_dir=$(cd "$mobile_dir/.." && pwd)
ios_dir="$mobile_dir/ios"
bash "$ios_dir/prepare-artwork.sh"
: > "$ios_dir/Neejee/review-hosts.txt"
for review_host in neejee-plaform2-git-release-neeje-ddbb5c-akms-projects-1230b0a9.vercel.app "$@"; do
  if [[ ! "$review_host" =~ ^neejee-plaform2-[a-z0-9-]+-akms-projects-1230b0a9\.vercel\.app$ ]]; then
    echo 'Only exact approved Neejee project hostnames may be packaged.' >&2; exit 2
  fi
  printf '%s\n' "$review_host" >> "$ios_dir/Neejee/review-hosts.txt"
done
xcodebuild -project "$ios_dir/Neejee.xcodeproj" -target Neejee -configuration Debug -sdk iphonesimulator \
  SYMROOT="$repo_dir/mobile/build/ios" CODE_SIGNING_ALLOWED=NO build
