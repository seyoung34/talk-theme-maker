# TalkTheme Android

Remote HTTPS shell for `https://talktheme.shop`, identified by `TalkThemeAndroid/1`.
Dependencies and lockfile are isolated from the Next.js app. Future iOS native files belong in `mobile/ios`.

## Build

Install Node 22+, JDK 21 and Android SDK API 36 / Build Tools 36.0.0.
From `mobile`: `npm ci`, `npm run sync`, `npm test`, `npm run check:policy`.
From `mobile/android`: `./gradlew assembleDebug` or `./gradlew bundleRelease` (Windows: `gradlew.bat`).
Set `ANDROID_HOME` or untracked `android/local.properties` to the SDK location.
Release version is 1.0.1 (code 2); increment code for every Play upload.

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
This prepares domain association; OAuth callback/session exchange still needs end-to-end verification before enabling native OAuth.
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

## 원격 WebView 카카오 로그인 운영 준비

1. Supabase Dashboard → Authentication → URL Configuration → Redirect URLs에 `https://talktheme.shop/mobile/auth/return`과 `https://talktheme.shop/mobile/auth/return?nonce=*` 패턴을 추가한다. 실제 인증에서 nonce 쿼리가 유지되는지 확인한다.
2. Play Console의 앱 서명 인증서 SHA-256과 Android 패키지명을 담은 Digital Asset Links 문서를 `https://talktheme.shop/.well-known/assetlinks.json`에 게시한다. 업로드 키 대신 Play 앱 서명 키를 사용한다.

Play 설치본에서 앱 실행 중과 종료 상태 모두 복귀를 확인한다. App Link가 승인되지 않아 외부 브라우저에서 `/mobile/auth/return`이 열리면, 페이지가 `intent://`(패키지 `shop.talktheme.app` 지정)로 앱 복귀를 자동 시도하고 "앱으로 돌아가기" 버튼도 표시한다. 브라우저가 자동 이동을 막을 수 있어 버튼은 필수다. `code`·`nonce`·`error`·`error_code`만 형식을 검증해 전달하며, 값이 없거나 잘못되면 안내만 표시한다. `S.browser_fallback_url`을 넣으면 Chromium이 앱 열기 확인창을 띄우지 않으므로 추가하지 않는다. PKCE 검증 쿠키가 남은 원래 WebView에서만 코드를 교환한다.

Android singleTask 복귀 시 기존 OAuth URL이 다시 열릴 수 있어 App Link 처리 중 Browser.close()를 호출하지 않는다. 홈에서 앱 아이콘으로 복귀할 때 browserFinished 이벤트가 누락될 수 있어 Browser.open()이 완료되면 로그인 버튼을 다시 활성화한다.
