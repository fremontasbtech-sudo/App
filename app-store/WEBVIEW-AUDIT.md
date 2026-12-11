# Firebird Hub in a Capacitor iOS WebView: audit

Written 2026-12-11. This is a read-only audit of `FirebirdHub/` (index.html, app.js, vision.js, styles.css, felipe-core.js, plus teacher.html and the `api/` CORS code) for what breaks or misbehaves when the files are bundled into a Capacitor iOS app and served from `capacitor://localhost` inside WKWebView. No source files were changed.

Decisions this audit assumes: iOS v1 has no Google sign-in, the student may type a first name on the device, the Schoology iCal link works without sign-in, and the native layer adds local notifications, haptics, the share sheet, offline data, and an app icon and splash.

Line numbers are from the files as of 2026-12-11 (app.js `?v=68`, styles.css `?v=56`, vision.js `?v=29`).

## Status after App commit ff8a2ca and website commit 127e63d (critic pass, 2026-12-11 09:40 PT)

The audit above was written against app.js `?v=68`; commit ff8a2ca (app.js `?v=69`) already acts on most MUST FIX items, so the line numbers below are now off by up to a few dozen lines. Where each item stands:

| Item | Status |
|---|---|
| M1, M2 | Done: `API_BASE` (`app.js` line 42) is `https://firebirdhub.vercel.app` when `window.FH_NATIVE` is set. The flag is named `NATIVE`, not `IS_NATIVE`. |
| M3 | Done in the repo (`capacitor://localhost` in both `ALLOWED_ORIGINS`). Live check not possible from this Mac (its network filter blocks firebirdhub.vercel.app); run the curl preflight from another network. |
| M4 | Done and verified live: the preflight to `www.fremontasb.org/api/contact` returned `Access-Control-Allow-Origin: capacitor://localhost` at 09:33 PT. |
| M5, M6, M7 | Done on native: `initGoogleSignin` returns early, the dialog becomes "Your name and Schoology", `isSchoolEmail` accepts the on-device owner, and the Google wording only shows on the web. |
| M8 | Done: `ios-app/build-www.mjs`. It still copies `vision.js` and `manifest.webmanifest`. |
| **M9 (new)** | **Open, blocking.** `ios-app/native/native.js` line 89 has `quiet(SB.setStyle({ style: "DARK" }) // light text on the cardinal header); }`. The `//` comment swallows `); }`, so the file is a syntax error (`node --check` fails) and none of it runs. `window.FH_NATIVE` is then never set, so every fix above is switched off in the app: relative `/api` URLs, Google sign-in offered, no reminders or haptics, links opening inside the web view. Fix: move the comment after the `}`, run `node --check`, then `npm run sync`. Add `node --check native/native.js` to `build-www.mjs` so this can't ship again. |
| S1 | Done in native.js (click handler plus `window.open` override, Browser plugin), once M9 is fixed. |
| S2 | Open: Gmail compose links now open in the in-app Safari sheet, which usually lands on a Google sign-in page. Use `mailto:` on native. |
| S3 | Done in native.js (`StatusBar.setStyle`), once M9 is fixed; `ios.backgroundColor` is `#FBF6EC`. |
| S4, S5 | Done in styles.css under `html.native` (overscroll, tap highlight, callouts, selection). |
| S6 | Open: no Keyboard plugin or config yet. |
| S7 | Open: `@capacitor/preferences` is installed but the app still keeps the name, Schoology link and reminders in localStorage. |
| S8, S9, S11 | Open. |
| S10 | Done: both purpose strings are in `Info.plist`. |
| S11b | Partly: reminders and morning notes use `new Date(y, m, d, h, min)` in the phone's own time zone, which is right only on phones set to Pacific time (same as N7). |
| N5 | Open: `FHNative.share` exists but nothing calls it, so the app has no share button. |


---

## MUST FIX before App Review

### M1. Ask Felipe calls a relative URL, so it can't reach the server
- **Where:** `app.js:3382` `fetch("/api/ask", ...)`.
- **What breaks:** inside the app, `/api/ask` resolves to `capacitor://localhost/api/ask`. Capacitor serves bundled files there, so the request gets a 404 or an HTML page, and every question Felipe can't answer from local data fails. A reviewer who taps Ask Felipe and asks anything open-ended sees "try again", which reads as a broken feature (Guideline 2.1).
- **Fix:** add one base constant near the top of app.js and use it for every serverless call:
  ```js
  const API_BASE = location.protocol.startsWith("http") ? "" : "https://firebirdhub.vercel.app";
  ```
  Then `fetch(API_BASE + "/api/ask", ...)`. The web app keeps calling its own origin (preview deployments keep working); only the bundled app uses the absolute URL.

### M2. Schoology calls a relative URL too
- **Where:** `app.js:2268` `const SGY_API = "/api/schoology";`, used at `app.js:2291`.
- **What breaks:** same as M1. Connecting a Schoology link always ends with "We couldn't reach Schoology just now".
- **Fix:** `const SGY_API = API_BASE + "/api/schoology";`.

### M3. The serverless functions reject the app's origin
- **Where:** `api/ask.js:69` (`ALLOWED_ORIGINS`) with `originOk` at `api/ask.js:111-116`, and `api/schoology.js:23` (`ALLOWED_ORIGINS`) with `allowedOrigin` at `api/schoology.js:32-37`.
- **What breaks:** WKWebView sends `Origin: capacitor://localhost`. In ask.js, `originOk` checks the list, then compares `new URL(o).host` (`localhost`) with the request host (`firebirdhub.vercel.app`), so it returns 403 "origin not allowed". In schoology.js the origin is not in the list, so it returns 403 `{error:"origin"}`. Even after M1 and M2, both features still fail.
- **Fix:** add `"capacitor://localhost"` to both `ALLOWED_ORIGINS` arrays (and `"https://localhost"` if an Android build is planned; Capacitor Android has used the https scheme by default since Capacitor 6). Both files already answer `OPTIONS` with the right headers, so the JSON preflight then passes. Deploy the functions to Vercel before the first TestFlight build. `marker/build.mjs` rewrites the same `const ALLOWED_ORIGINS = [` line for the review copy; keep that exact text so the review build still works.

### M4. The feedback form saves the message but shows "That didn't send"
- **Where:** `app.js:1634` (`CONTACT_API`) and `app.js:1688-1692`; server side `fremontasb-site/api/contact.js:39-41` (`APP_ORIGINS` and `appOrigin`).
- **What breaks:** the app posts as `text/plain`, a simple request, so the website function runs and writes the row to the Contact tab. Because `capacitor://localhost` is not in `APP_ORIGINS`, no `Access-Control-Allow-Origin` header comes back, the WebView blocks the response, `fetch` rejects, and the app shows "That didn't send. Your message is still here". The student taps Send again and ASB gets duplicates. A reviewer will see a form that always fails.
- **Fix:** in the website repo, add `'capacitor://localhost'` to `APP_ORIGINS` in `api/contact.js`, push, and check that `curl -i -X OPTIONS -H "Origin: capacitor://localhost" https://www.fremontasb.org/api/contact` returns that origin. The other website feeds (`api/sheet`, `api/clubs`, `api/announcements`, `api/events`) already send `Access-Control-Allow-Origin: *` and need nothing.

### M5. Google sign-in is still loaded and offered
- **Where:** `index.html:42-45` (header "Sign in" button), `index.html:590-600` (`#signinDialog` titled "Google sign-in", `#gsiBtn`); `app.js:2240-2256` (`initGoogleSignin` loads `https://accounts.google.com/gsi/client`), `app.js:2257` (button opens the dialog), `app.js:2575` (`initGoogleSignin()` runs on every start).
- **What breaks:** Google blocks OAuth inside embedded web views (`disallowed_useragent`), and the GIS popup flow can't return to WKWebView: Capacitor sends the popup out to Safari and the callback never fires. The reviewer taps "Sign in", sees a Google button, and the flow dead-ends. That is a rejection under Guideline 2.1 (incomplete feature). The app also makes a network request to Google on every launch for nothing.
- **Fix:** add a native flag once, near `CONFIG`:
  ```js
  const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  ```
  When `IS_NATIVE`: skip `initGoogleSignin()`; hide `#signinBtn` and replace it with a small "Your name" control (or put the name field in More, Settings) that saves a first name to local storage; never show `#gsiBtn` or `#signinNote`; retitle the dialog "Connect Schoology". `renderHello` (`app.js:2584-2586`) should read the typed first name instead of `signedIn.name`, and `app.js:2223` (prefilling `csName` from Google) should use it too.

### M6. Schoology is locked behind Google sign-in
- **Where:** `app.js:2278` `sgyConnected()` requires `signedIn.email` and `sgy.email === signedIn.email`; `app.js:2279` `sgyLoad()` rejects saved data without `v.email`; `app.js:2309-2311` `sgyConnect` stores `owner = signedIn.email` and returns early when it is empty; `app.js:2493-2498` `renderSgyStep()` hides the whole step when `!signedIn.email` and blocks non-school emails; `app.js:2397-2399` the invite text talks about signing in with @student.fuhsd.org; `app.js:2228` closes the dialog only after sign-in.
- **What breaks:** with no sign-in, the "Connect Schoology" button on Home and Schedule opens a dialog with only a Close button, so the decided feature ("Schoology iCal link still works without sign-in") does not exist in the app.
- **Fix:** when `IS_NATIVE`, use a fixed device owner instead of the email, for example `const SGY_OWNER = IS_NATIVE ? "device" : signedIn.email;`, and use it in `sgyConnected`, `sgyLoad`, `sgyConnect` and the `storage` listener (`app.js:2558-2573`). In `renderSgyStep`, skip the `!signedIn.email` and `isSchoolEmail` checks on native and show the paste steps straight away. Keep the "Disconnect Schoology" button as the way to forget the link. Change the invite copy on native to "Paste your Schoology calendar link once to see your assignments here."

### M7. Wording that promises a Google account
- **Where:** `index.html:592` blurb ("Sign in with your school Google account..."), `app.js:2202` (same text set in JS, plus the Spanish), `app.js:2209-2212` ("Google sign-in isn't set up yet" / "isn't reachable on this network"), `app.js:2397-2399`, `app.js:2496` ("sign out and sign in with your @student.fuhsd.org account"), and the matching `I18N_EN_ES` entries.
- **What breaks:** a reviewer reads instructions for a feature that is not in the build (Guideline 2.3, accurate metadata and UI).
- **Fix:** gate each string on `IS_NATIVE` with plain replacements, for example "Paste your Schoology calendar link to see your assignments on Home and the Schedule tab." Add the new strings to `I18N_EN_ES`.

### M8. Only bundle what the app uses
- **Where:** the `FirebirdHub/` folder holds `api/` (server code, including `api/marker.js`), `teacher.html`, `HANDOFF.md`, `README.md`, `package.json`, `package-lock.json`, `vercel.json` and `manifest.webmanifest`.
- **What breaks:** if `webDir` points at `FirebirdHub/`, all of that ships inside the app. `teacher.html` (the Fire Bucks staff console) asks for the camera with `getUserMedia` (`teacher.html:226`) and prints a demo PIN (`teacher.html:246`, `teacher.html:296`). It is unreachable, but a camera call without a purpose string crashes the app, and shipping a staff PIN screen in a student app invites questions. The server code is not secret (keys are Vercel env vars), but it is dead weight.
- **Fix:** add a small copy script (for example `app-store/build-www.sh`) that copies only `index.html`, `app.js`, `styles.css`, `felipe-core.js`, `club-match.js`, `vision.js`, `qr.js` and `assets/` into `www/`, and set `webDir: "www"` in `capacitor.config`. Build from the repo source, never from the review deployment, so the marker overlay (`/marker-overlay.js`, added only by `marker/build.mjs`) can never end up in the app.

---

## SHOULD FIX

### S1. External links: open them in an in-app browser, not by accident
- **Where:** every `target="_blank"` link: `index.html:282` (Multicultural Fair form), `index.html:315` (slides), `index.html:322-325` (Instagram, Gmail compose, clubs sheet, fremontasb.org/clubs), `index.html:355-362` (athletics site links), `index.html:472-473` (Instagram, fremontasb.org); `app.js:413` (event photos), `app.js:790`, `app.js:886`, `app.js:1107` (team pages), `app.js:2393` (Schoology item rows), `app.js:2514` (Schoology settings), `app.js:2877` (announcement "Learn more"). The app does not call `window.open` anywhere.
- **What happens:** Capacitor iOS opens a `_blank` link in Safari, which takes the student out of the app with no way back except the system "back to Firebird Hub" chip. Long-pressing any of these links also shows a link preview that loads the page in a WebKit preview.
- **Fix:** add `@capacitor/browser` and one delegated click handler on native: for any `a[href^="http"]` (and `target="_blank"`), call `e.preventDefault(); Browser.open({ url: a.href })`. That opens SFSafariViewController inside the app with a Done button. Keep Instagram and other universal links going to `App.openUrl` (or plain `location.href`) so they open the Instagram app.

### S2. Gmail compose links are the wrong tool on an iPhone
- **Where:** `index.html:323` (`mail.google.com/mail/?view=cm...` for fremontclubs@gmail.com), `app.js:1767` and `app.js:2134` (club email buttons).
- **What happens:** in Safari on a phone, the Gmail compose URL usually lands on a Google login page or the mobile Gmail site instead of a compose screen. The Gmail links exist because `mailto:` does nothing on school Chromebooks, which doesn't apply to an iPhone.
- **Fix:** on native, build `mailto:` links instead (`"mailto:" + emails.join(",")`) and open them with `location.href` or `App.openUrl`; iOS hands them to the student's default mail app. Keep the Gmail URL for the web.

### S3. Status bar and notch
- **Where:** `index.html:5` (`viewport-fit=cover`, good), `index.html:10` (`apple-mobile-web-app-status-bar-style`, ignored in Capacitor), `styles.css:59` (header `padding-top: env(safe-area-inset-top)`), `styles.css:415-418` (bottom nav with `env(safe-area-inset-bottom)`), `styles.css:647-653` (Ask button and panel).
- **What happens:** the safe-area work is already done, so content clears the notch and home indicator as long as the WebView runs edge to edge. The status bar text color is not controlled: on the cardinal header, the default dark text is hard to read.
- **Fix:** keep `ios.contentInset: "never"` in `capacitor.config` (the default), add `@capacitor/status-bar`, and call `StatusBar.setStyle({ style: Style.Dark })` (light text) at start. Set `ios.backgroundColor: "#8F1106"` or the paper color so the area behind the WebView never flashes white. Check on an iPhone with a Dynamic Island and on an iPad in landscape (`styles.css:418` already pads the sides).

### S4. Overscroll bounce shows the page edge
- **Where:** `styles.css:27-38` (no `overscroll-behavior` on `html` or `body`); dialogs and Felipe already use `overscroll-behavior: contain` (`styles.css:1361`).
- **What happens:** pulling down past the top rubber-bands the whole page, including the sticky header and the fixed bottom nav, and shows the WebView background above the header. That is the clearest "this is a web page" tell, which matters under Guideline 4.2 (minimum functionality, web wrappers).
- **Fix:** add `html, body { overscroll-behavior: none; }` (supported in iOS 16 and later), and set the `capacitor.config` `ios.backgroundColor` to the header color so any bounce that remains matches. If pull-to-refresh is wanted later, build it on `refreshLive()`.

### S5. Long-press callouts and text selection on app controls
- **Where:** `styles.css` has no `-webkit-touch-callout`, `user-select` or `-webkit-tap-highlight-color` rules. The bottom nav is made of links (`index.html:563-587`, `href="#home"` and so on), as are the link rows.
- **What happens:** long-pressing a tab shows a link preview with `capacitor://localhost/#home`, and long-pressing a button can start a text selection with the loupe. Taps flash a gray highlight box. All of these feel like a website.
- **Fix:**
  ```css
  html { -webkit-tap-highlight-color: transparent; }
  .bottomnav, .topnav, header.site, .btn, .cbtn, .linkrow, .askfab, button, summary {
    -webkit-touch-callout: none; -webkit-user-select: none; user-select: none;
  }
  ```
  Leave event text, announcements and Felipe's answers selectable so students can copy them. S1's link handler also stops the link preview on external links.

### S6. The keyboard covers inputs next to fixed bars
- **Where:** `styles.css:415` (bottom nav, `position:fixed; bottom:0`), `styles.css:647-653` and `680` (Ask Felipe button and panel pinned to the bottom), `index.html:541` (`#askInput`).
- **What happens:** with Capacitor's default keyboard handling, the WebView resizes and fixed bottom elements ride up on top of the keyboard. The bottom nav then sits over the feedback form or the club search field, and Felipe's panel can get squeezed.
- **Fix:** add `@capacitor/keyboard` and set `Keyboard: { resize: "body" }` in `capacitor.config`; on `keyboardWillShow` add a `kb-open` class to `body` and hide `.bottomnav` and `.askfab` while it is set. Inputs are already 16 px (`styles.css:304`), so iOS won't zoom on focus.

### S7. Keep important data out of WebView-only storage
- **Where:** `localStorage` is used for everything: sign-in (`app.js:2172`), Schoology link and list (`app.js:2279-2284`, `fh_schoology_v1`), language and text size (`app.js:3154-3155`, `3230`, `3235`), Felipe's id (`app.js:3280-3284`), and the data caches (`fh_events_v1` at `app.js:609`, `fh_sports_v3` at `app.js:741`, clubs at `app.js:1740`, announcements at `app.js:1928`, spirit at `app.js:2795`, weather at `app.js:2644`).
- **What happens:** localStorage works and persists in Capacitor, but iOS can clear WebKit website data when the phone is low on storage, and the app starts with a fresh `capacitor://localhost` origin, so nothing carries over from the home-screen web app. Losing the caches is fine (they refill). Losing the Schoology link, the typed first name, the language and the notification choices is annoying.
- **Fix:** keep the caches in localStorage. Move the small user settings (first name, Schoology link, `fhLang`, `fhTextSize`, notification preferences) to `@capacitor/preferences`, with a localStorage fallback on the web. Read them once at start before the first render.

### S8. The bundled app won't get code updates from Vercel
- **Where:** everything typed into the code: `SCHEDULES` (`app.js:103`), `SPECIAL_DAYS`, `NO_CLASSES`, `SCHOOL_YEAR`, the built-in `EVENTS` starter list (`app.js:239-247`, still holds August to April 2026-27 events), club key dates in `index.html:270-285`, and `SPIRIT_DAYS` (`app.js:22-28`).
- **What happens:** today a push to `main` reaches every phone in about a minute. In the App Store build, these files are frozen until a new version passes review. A changed rally schedule or a new no-school day would be wrong in the iPhone app and right on the web. On a first launch with no network, the starter `EVENTS` list shows past events (HANDOFF item 23).
- **Fix:** (a) replace the starter `EVENTS` with an empty list and a calm loading state in the native build; (b) move the yearly tables into a small JSON file served by the website or the app's Vercel project (for example `https://firebirdhub.vercel.app/data/calendar.json`), fetched at start, cached, with the bundled copy as the fallback; (c) until then, plan an App Store update every time a table changes, and keep the August update on the checklist.

### S9. Offline first launch and fonts
- **Where:** `index.html:14-18` loads Barlow Condensed and Atkinson Hyperlegible from Google Fonts.
- **What happens:** with no network on first launch, the app falls back to system fonts and looks different from every other launch. Each launch also contacts Google.
- **Fix:** download the two font families (both are SIL Open Font License), put the `woff2` files in `assets/fonts/`, and replace the Google Fonts links with `@font-face` rules in styles.css. Then the bundle renders correctly offline, and the App Privacy answers don't need to account for Google Fonts.

### S10. Camera and photo strings for the Spirit Fit Check
- **Where:** `index.html:200` `<input type="file" id="spPhoto" accept="image/*">`; the form is shown only when `CONFIG.apiUrl` is set and a `SPIRIT_DAYS` date is current (`app.js:9`, `app.js:22-28`), so it is hidden in v1.
- **What happens:** when the form shows, iOS offers Take Photo, Photo Library and Choose File. Choosing Take Photo without `NSCameraUsageDescription` in Info.plist crashes the app.
- **Fix:** add `NSCameraUsageDescription` ("Firebird Hub uses the camera only when you take a photo of your spirit day outfit.") and `NSPhotoLibraryUsageDescription` ("Firebird Hub uses a photo you pick only to check your spirit day outfit.") to `ios/App/App/Info.plist` now, so turning the form on later can't crash the app. Add `capture="environment"` only if the camera should open directly.

### S11. The vision model download (Transformers.js) is large and from a CDN
- **Where:** `vision.js:184-196` imports `https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2` at runtime and loads `Xenova/clip-vit-base-patch32` (q8) from Hugging Face; `vision.js:219-221` caps the wait at 12 s and falls back to the color check.
- **What happens:** the first Fit Check downloads roughly 90 to 150 MB of model plus about 10 to 20 MB of WebAssembly (estimates, not measured) on cellular, without asking. Transformers.js caches models in Cache Storage; check on a device that `window.caches` exists under `capacitor://localhost` (`window.isSecureContext` should be true), or the model downloads again on every launch. Guideline 2.5.2 itself has no WebKit exception, but the Apple Developer Program License Agreement allows interpreted code run by WebKit as long as it doesn't change the app's main purpose, so this is mostly about cost, reliability and shipping a dormant feature (2.3.1), not a likely rejection. It only runs when the hidden Spirit Wear form is on.
- **Fix:** before the first download, show "The outfit check needs a one-time download of about 100 MB. Use Wi-Fi?" with a "Use the quick color check" choice. Bundle the Transformers.js file in `www/vendor/` instead of loading it from jsDelivr. Mention the Hugging Face download in the App Privacy answers if the form ships.

### S11b. Local notifications need real times, not `nowPST()` times
- **Where:** `app.js:377` `nowPST()` (and `felipe-core.js:714`) builds a fake `Date` whose local fields read as Pacific time; `app.js:239-247` builds event times with `new Date(y, m, d, h, min)` in the device's own zone; `app.js:1155`, `1285` work in minutes of the PT day.
- **What happens:** these values work for display when the phone is set to Pacific time. Passed to `LocalNotifications.schedule({ at })`, a `nowPST()`-based `Date` fires at the wrong moment on any phone not set to PT (by the difference in hours), and the class-ending alerts would drift around daylight saving changes if built the same way.
- **Fix:** write one helper that turns a PT wall time (`"2026-12-14"`, `"3:50"`) into a true instant (for example by computing the PT offset for that date with `Intl.DateTimeFormat(..., { timeZone: "America/Los_Angeles", timeZoneName: "shortOffset" })`), and use it for every notification. Reschedule notifications on app start and when data refreshes, since bell schedules and game times change. Cancel and replace by id so students never get duplicates.

---

## NICE

### N1. Back navigation and history
- **Where:** `app.js:288-293` (`show` pushes a `#view` history entry on each tab tap), `app.js:345-363` (`hashchange` closes a dialog or Felipe first).
- **What happens:** iOS has no back button, and Capacitor turns off WKWebView's edge swipe by default, so these entries just pile up harmlessly. Nothing breaks.
- **Fix:** none needed. If the edge swipe is ever turned on (`allowsBackForwardNavigationGestures`), the existing `hashchange` logic already does the right thing. On native, `replaceState` instead of `pushState` keeps the history short.

### N2. Web app manifest and Apple web-app tags
- **Where:** `index.html:7-11`, `index.html:20-21`, `manifest.webmanifest`.
- **What happens:** ignored in the native app, harmless.
- **Fix:** drop them from the `www/` copy in the M8 script to keep the bundle clean. There is no service worker, so nothing else assumes the PWA.

### N3. Google Slides iframe
- **Where:** `index.html:313` (`iframe data-src="https://docs.google.com/presentation/.../embed"`), loaded on open at `app.js:2029`.
- **What happens:** the embed should play in WKWebView because it is a public deck and needs no cookies. Links inside the deck try to navigate the iframe or open a new window.
- **Fix:** test it on a device. If Capacitor's navigation policy blocks the iframe, add `docs.google.com` to `server.allowNavigation`. The "Open the slides" link at `index.html:315` should go through S1's in-app browser.

### N4. Clipboard paste for the Schoology link
- **Where:** `app.js:2508` (`canPaste` checks `navigator.clipboard.readText`), `app.js:2544-2546`.
- **What happens:** works in WKWebView on iOS 13.4 and later. iOS shows its "Allow Paste" bubble first, which is expected.
- **Fix:** optional: `@capacitor/clipboard` reads without the bubble on some versions. Keep the plain paste field as the fallback.

### N5. Native share sheet
- **Where:** the app has no share buttons today (`navigator.share` is not used).
- **What happens:** nothing breaks. `navigator.share` exists in WKWebView, but `@capacitor/share` gives the full native sheet.
- **Fix:** when share buttons are added (an event, a game, a club), call `Share.share({ title, text, url })` on native and `navigator.share` on the web. Use `https://firebirdhub.vercel.app/#...` or a fremontasb.org page as the URL, never `location.href`, which would be `capacitor://localhost/...`.

### N6. Fire Bucks QR links point to an address that doesn't exist
- **Where:** `app.js:1524` `giveLink()` falls back to `https://fremontasb.org/hub/` when the protocol isn't http.
- **What happens:** Fire Bucks is off (`FEATURES.fireBucks = false`, `app.js:35`), so nothing shows. If it is turned on in the native app, every QR code points to a page that isn't there (HANDOFF item 3, option b, was never built).
- **Fix:** use `https://firebirdhub.vercel.app/` as the fallback, and leave Fire Bucks off in v1.

### N7. Students whose phone isn't set to Pacific time
- **Where:** `app.js:239-247` (starter events in device time) compared with `nowPST()` (`app.js:377`, `app.js:384`).
- **What happens:** same as the web app today: correct only when the phone is in PT. Almost every student is, so this is low risk.
- **Fix:** covered by the helper in S11b if all event times go through it.

### N8. Weather and other keyless feeds
- **Where:** `app.js:2637` (Open-Meteo), `app.js:254` (clubs gviz fallback), `app.js:43` (sheet proxy).
- **What happens:** all send `Access-Control-Allow-Origin: *` and work from `capacitor://localhost` unchanged.
- **Fix:** none. List Open-Meteo and the fremontasb.org feeds as data sources in the App Privacy answers (no personal data is sent).

### N9. Review copy overlay
- **Where:** `marker/build.mjs`, `marker/annotate.js`, `FirebirdHub/api/marker.js`.
- **What happens:** the overlay is added only when the `firebirdhub-review` Vercel project builds, so the repo's `index.html` never references it.
- **Fix:** none beyond M8 (build `www/` from the repo files and leave `api/` out).

---

## Checklist for the first TestFlight build
1. Deploy M3 (app functions) and M4 (website contact) first, then check each with a `curl` preflight that sends `Origin: capacitor://localhost`.
2. Make the app changes for M1, M2, M5, M6 and M7, gated on `IS_NATIVE`, so the web app is unchanged. Bump the `?v=` numbers as usual for the web.
3. Add the `www/` copy script (M8) and the Info.plist strings (S10).
4. On a real iPhone, on cellular (school Wi-Fi blocks the backend): ask Felipe an open question, connect a Schoology link, send a feedback message once and confirm one row in the Contact tab, open each external link, rotate to landscape, open the keyboard on each form, and launch once in airplane mode.
