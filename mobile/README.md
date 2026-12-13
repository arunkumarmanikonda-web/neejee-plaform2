# Neejee mobile

The Android preview and iPhone/iPad companions use the existing Neejee identity and Surkh artwork. The Android, iPhone and iPad apps search the live catalogue by product, craft or colour. Results show product photography and prices from the store, and identify fashion enquiries separately. Selecting a result opens its product page or the selected saree or suit. The native shop also opens guest shopping, order tracking, Aaina and Sakhi. Staff workspace opens product creation, listings, inventory, orders and store settings after the website checks the staff session and permissions. Product data, customer authentication, camera consent and checkout stay with the first-party site in an Android browser Custom Tab or iOS Safari View Controller. A browser compatible with HTTPS is required on Android. Native screens do not read cookies, handle card data or hold integration keys.

The Google Play build opens the live storefront directly in a Trusted Web Activity. Its website association uses the Play app-signing certificate in `public/.well-known/assetlinks.json`. Checkout opens on neejee.com in the same browser profile so the bag and login carry over. The preview APK below is a separate review utility.

## Test builds

| Platform | Build command | Output |
| --- | --- | --- |
| Android 8+ | With JDK 17+, Android SDK Platform 36 and Build Tools 36.0.0 present, set ANDROID_SDK_ROOT and run bash mobile/android/build-test.sh | mobile/build/Neejee-Android-Test.apk |
| iPhone and iPad, iOS 16+ | On macOS with Xcode 26+ and the iOS 26 SDK or later, run bash mobile/ios/build-simulator.sh | mobile/build/ios/Debug-iphonesimulator/Neejee.app |

Both test builds accept the project-verified stable release preview host, neejee-plaform2-git-release-neeje-ddbb5c-akms-projects-1230b0a9.vercel.app. They also accept optional exact, trusted deployment hostnames as build arguments. Verify each additional hostname against the Neejee Vercel project before including it. Tap Review storefront options and paste the shared link supplied with the build, or select Use public shop. Only its origin is retained by the native shell; the browser receives the share link for normal preview access. The native app does not store preview tokens.

The **Build Neejee test apps** workflow builds both targets on mobile pull requests and manual dispatch. On a push to the integration release branch it can build the iPhone/iPad simulator app when its source or native artwork changes. Each Android build creates its own temporary testing signature. Uninstall an earlier test APK before installing a different test build. The iOS simulator product runs in Simulator and cannot be installed on a physical iPhone. The web app can be installed on iPhone or iPad from Safari.

## Distribution

The application ID and bundle ID are both com.neejee.mobile.preview for testing. Confirm the verified production IDs, existing Play upload lineage, app version counters and Apple provisioning before preparing store releases. The scripts never publish or access signing accounts. Complete on-device tests for login, staff camera consent and retake, bag, payment-provider handoff and return-to-order on each platform before release.

## Store preparation

The Android bundle and iOS device archive use the live Neejee storefront. The default candidate ID is `com.neejee.mobile` and the default Android version is 1.0.1 (build 2) and the default iOS version is 1.0 (build 1). Set `NEEJEE_APP_ID`, `NEEJEE_BUILD_NUMBER` and `NEEJEE_VERSION` to match the records in Oye Imagine Private Limited’s own developer accounts before signing. Keep the existing store identity and upload key when updating an existing listing.

- Android requires Gradle 8.13, JDK 17 or 21 and Android SDK 36. Run `bash mobile/android/build-bundle.sh`. Sign `mobile/build/Neejee-Android-unsigned.aab` with the merchant’s registered Play upload key before uploading it to the internal test track.
- iPhone and iPad require Xcode 26 or later with the iOS 26 SDK or later. Run `bash mobile/ios/build-archive.sh` to produce `mobile/build/Neejee.xcarchive` for physical devices. For a signed archive, set `NEEJEE_APPLE_TEAM_ID` to the registered team ID on a Mac with its signing identity and profile. Open the signed archive in Xcode Organizer to validate and distribute it to TestFlight.

The mobile pull request checks build both unsigned artifacts alongside the installable Android test APK and the iOS simulator build.
