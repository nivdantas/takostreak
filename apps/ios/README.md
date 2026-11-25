# TakoStreak for iPhone

The SwiftUI app supports iOS 17 and later. It uses the same account, habit schedules, streaks and friends as the web app. TakoKit handles the API, the on-device cache and queued check-ins. The widget and Shortcuts share the signed-in account through an App Group and Keychain access group.

## Run locally

1. Start the Bun backend on port 8000 as described in the [root README](../../README.md).
2. Open `TakoStreak.xcodeproj` in Xcode. Choose the **TakoStreak** scheme and an iPhone simulator.
3. Select your development team for both targets. Enable App Groups and Keychain Sharing for both and Sign in with Apple for the app. The default bundle IDs are `app.takostreak` and `app.takostreak.widgets`, and the App Group is `group.app.takostreak`. If those identifiers are unavailable for your team, update the targets in `project.yml`, the entitlements, the Info.plists and `TakoConfig` together.
4. Run the app. Debug points at `http://localhost:8000`. For a physical phone, set `TAKO_API_URL` to your Mac's LAN address and allow local-network access. Use email and password until Sign in with Apple is configured on the backend.

The Xcode project is generated from `project.yml`. When adding Swift files or changing target configuration, run `xcodegen generate` in this directory. Use XcodeGen 2.40 or later.

An optional local xcconfig can override both targets from the command line. Use the slash expansion below so Xcode doesn't parse the URL as a comment.

```xcconfig
DEVELOPMENT_TEAM = YOUR_TEAM_ID
SLASH = /
TAKO_API_URL = https:$(SLASH)$(SLASH)YOUR_API_HOST
```

## Verify

```sh
swift test --package-path Packages/TakoKit
xcodebuild -project TakoStreak.xcodeproj -scheme TakoStreak -sdk iphonesimulator build
```

On a Mac with only Swift Command Line Tools, `scripts/typecheck.sh` checks the portable SwiftUI code using the macOS SDK. It skips iOS-only code paths. If the Swift Testing plugin is missing from the compiler's default search path, pass `-Xswiftc -plugin-path -Xswiftc "$(xcode-select -p)/usr/lib/swift/host/plugins/testing"` to `swift test`.

On an iPhone, test offline check-ins across relaunch and reconnection, reminders after permission is granted, the Home and Lock Screen check-in buttons, and the **Check in a habit** action in Shortcuts. Local reminders are scheduled up to seven days ahead and refreshed when the app syncs. A friend can paste a shared web invite into the Friends tab. Direct app links use `takostreak://invite/<token>`.

## TestFlight and App Store

- Archive with Xcode 26 or later and an iOS 26 or newer SDK. Release requires an HTTPS `TAKO_API_URL`. See [Apple's SDK requirements](https://developer.apple.com/news/upcoming-requirements/).
- Set the backend's `APPLE_BUNDLE_ID` to the app target's identifier. Configure `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` for Apple token exchange and revocation. Verify first-time and returning Apple sign-in and in-app deletion on the signed build.
- Review the policy served at the production backend's `/privacy` before using that URL in App Store Connect. Configure a support URL, fill out the privacy and age-rating details, and provide screenshots and a review account for the signed build.

To use an xcconfig for an archive, add `-xcconfig /path/to/Local.xcconfig` to the Xcode build command or set the equivalent values in both targets' release build settings.
