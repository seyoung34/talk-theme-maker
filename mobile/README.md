# TalkTheme Android

Remote HTTPS shell for `https://talktheme.shop`, identified by `TalkThemeAndroid/1`.
Dependencies and lockfile are isolated from the Next.js app. Future iOS native files belong in `mobile/ios`.

## Build

Install Node 22+, JDK 21 and Android SDK API 36 / Build Tools 36.0.0.
From `mobile`: `npm ci`, `npm run sync`, `npm test`, `npm run check:policy`.
From `mobile/android`: `./gradlew assembleDebug` or `./gradlew bundleRelease` (Windows: `gradlew.bat`).
Set `ANDROID_HOME` or untracked `android/local.properties` to the SDK location.
Release version is 1.0.0 (code 1); increment code for every Play upload.

## Signing and CI

Create an upload key outside the repository:
`keytool -genkeypair -v -keystore talktheme-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
Keep an encrypted backup. Enroll in Play App Signing; the upload key differs from the Play distribution signing key.
Add GitHub Actions secrets `ANDROID_KEYSTORE_BASE64` (base64 of upload keystore),
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
Local signing additionally needs absolute `ANDROID_KEYSTORE_PATH`. No signing is applied unless all four local variables exist.
PR builds validate debug and unsigned release with JDK 21 / API 36. Dispatch Android build on a reviewed branch to obtain a signed AAB artifact; a dispatch fails explicitly if any required signing secret is missing.
Secrets are never exposed to PR builds. CI builds do not publish to Play or deploy the website.

## App Links / OAuth preparation

Copy `assetlinks.json.example` to the deployed website's `/.well-known/assetlinks.json` only after replacing the placeholder with the **Play app signing certificate SHA-256** from Play Console.
The file is deliberately not served with an invalid placeholder. Android declares only `https://talktheme.shop/mobile/auth/return`.
This prepares domain association; OAuth callback/session exchange still needs a separate implementation and end-to-end verification before enabling native OAuth.
External HTTPS links outside the app domain use Capacitor's system browser behavior; no external hosts receive bridge access.

## Release checks

- Verify source and release merged manifests with `node scripts/check-manifest-policy.mjs --require-merged`.
- Permission checks allow only INTERNET, ACCESS_NETWORK_STATE and AndroidX's app-private dynamic receiver signature permission; new plugin permissions require explicit review.
- Debug manifests legitimately have debuggable=true; `--debug` permits only that exception, never install permissions or cleartext.
- Test offline launch, retry, online recovery, hardware back, share cancellation, external links and cold/warm App Links on a device.
- Test release AAB through Play internal testing; check Play pre-launch report and Android 16 edge-to-edge rendering.
- For personal developer accounts subject to the closed-test requirement, recruit at least 12 opted-in testers continuously for 14 days and complete the production-access application; confirm current account requirements in Play Console.
- Complete privacy/data safety, account deletion, content rating, screenshots and policy declarations. APK installation is unsupported; never add install permissions or installer intents.
- Do not enable production OAuth or claim device validation based only on a passing CI build.

References: [Capacitor 8 SDK requirements](https://capacitorjs.com/docs/v8/android/setting-target-sdk), [environment](https://capacitorjs.com/docs/v8/getting-started/environment-setup).

## Review evidence

The PR review found that the injected Capacitor 8 Android bridge returns its App listener handle synchronously, while the original test mocked a Promise. The adapter now normalizes both forms with `Promise.resolve`, and the regression test uses the synchronous handle so registration cannot crash the runtime. Offline retry uses a same-origin referrer when available and otherwise returns to `/template`; WebView error pages do not reliably expose the failing URL, so recovery cannot promise the original page after every error.
