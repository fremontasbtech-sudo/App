# Firebird Hub on the App Store: review risks and the developer account

Written 2026-12-11 09:29 PT for the iOS version of Firebird Hub (Capacitor wrapper, web assets bundled, served from `capacitor://localhost`). Checked against the App Review Guidelines page, which shows "Last Updated: October 16, 2026", and Apple's developer news and help pages as of today. Sources are listed at the end of each section and in full at the bottom. Edited in a review pass on 2026-12-11 09:40 PT against App commit ff8a2ca; CRITIC.md lists every change and what is still uncertain.

What v1 is, for this review: no Google sign-in; the student can type a first name that stays on the phone; the Schoology iCal link still works; Ask Felipe sends questions to Google Gemini through `api/ask.js` (see section 3 and section 14: Gemini's own terms forbid apps likely used by people under 18, so v1 should ship Felipe without Gemini); the "Tell ASB anything" form sends name, the email the student types and message to the private Contact tab; native local notifications, haptics, share sheet, offline cached data, app icon and splash.

What the build actually has (App commit ff8a2ca, checked 2026-12-11 09:34 PT): "Remind me" buttons on the Home list's event and game cards, a "Morning schedule note" setting in More (7:15 AM on school days), haptics, outside links in an in-app Safari sheet, status bar styling, the first-name field and Schoology without sign-in. Not built yet: class-ending alerts, reminder buttons in the Sports tab, any share button (`FHNative.share` exists but nothing calls it), a Privacy link inside the app, a consent sheet before Felipe, a Felipe mode without Gemini, bundled fonts, and an app privacy manifest. `ios-app/native/native.js` has a syntax error on line 89 (a `//` comment swallows `); }`), so the whole native bridge fails to load; see CRITIC.md.

---

## Ranked risks (most likely rejection first)

| Rank | Guideline | Likelihood | One-line fix |
|---|---|---|---|
| 1 | 5.2.1 and 5.6.2 (seller name vs. school name and mascot) | High | Publish under the district's account, or attach a signed permission letter and say "student-run, not an official district app" |
| 2 | 4.2 and 4.2.2 (minimum functionality, web wrapper) | High | Lead with the native features; make the app clearly better than the website; explain in review notes |
| 3 | 5.1.2(i) and 5.2.2 (personal data to third-party AI; Gemini's terms) | High | Ship Felipe without Gemini in v1 (Gemini's terms bar apps likely used by under-18s); if any third-party AI ever stays, a one-time consent screen naming it, with a decline path |
| 4 | 2.5.2 and 2.3.1 (remote code in a dormant feature) | Low in v1 | The Fit Check is hidden while `CONFIG.apiUrl` is empty, so its jsDelivr import never runs; still bundle Transformers.js or strip the Fit Check from the iOS copy |
| 5 | 5.1.1(i) to (iv) (privacy policy, consent, purpose strings) | Medium | An app-specific privacy policy linked in App Store Connect and in the app; accurate App Privacy label |
| 6 | 2.1 (completeness, review notes) | Medium | No dead or hidden features in the build; full review notes; a reviewer can reach every screen without a school account |
| 7 | 2.3.1 (hidden or dormant features) | Medium | Strip Fire Bucks code, `teacher.html` and the off Spirit Wear backend from the bundle |
| 8 | 2.3 metadata (name, screenshots, description) | Medium | Real in-app screenshots, no "official" claims unless the district publishes it, no Android or web mentions |
| 9 | Age rating questionnaire (2025 tiers and the 2026 descriptors) | Medium | Answer honestly with Felipe in mind; expect 9+ or 13+, never Kids |
| 10 | 4.2.3(ii) and 2.5.6 (large first-run download, in-app web browsing) | Low-medium | Ask before the CLIP model download; open outside links in Safari or SFSafariViewController |
| 11 | 1.2 (user-generated content) | Low | The contact form is private to ASB, not published; say so in review notes |
| 12 | 4.8 (login services) | Low in v1 | No login in v1; if Google sign-in returns, the education exception covers a school-account-only login |
| 13 | 5.1.1(v) (account deletion) | Low in v1 | No accounts in v1; still add "Clear my data on this phone" |
| 14 | 5.2.2 (third-party services: Gemini, Schoology, Google Slides, Open-Meteo, sheets) | High for Gemini, low for the rest | Gemini: see rank 3. Open-Meteo: show its attribution. Schoology link is the student's own feed |
| 15 | 4.5.4 and 5.1.2(i) (notifications) | Low | Notifications optional, asked for in context, never required |
| 16 | 1.3, 5.1.4 (Kids category, children's data) | Low if you don't opt in | Do not choose the Kids category; audience is high school students |
| 17 | Export compliance (`ITSAppUsesNonExemptEncryption`) | Low (paperwork) | Already NO in `Info.plist`; the app only uses Apple's built-in HTTPS |
| 18 | Apps meant for one organization (section 18) | Medium | Ask for Unlisted distribution in the first submission and say who the app is for |
| 19 | 2.1 crash or dead native layer (`native.js` syntax error) | Certain until fixed | Fix line 89 of `ios-app/native/native.js`, run `node --check`, rebuild `www/` |

---

## 1. Guideline 5.2.1 (intellectual property) and 5.6.2 (developer identity): school name, mascot and who the seller is

**What it says.** 5.2.1: don't use other people's trademarks, copyrighted works or names without permission, and the person submitting must own or be licensed to use the IP. 5.6.2: what you tell Apple and customers about who you are must be accurate. 2.3.9: you need the rights to everything in your screenshots and previews.

**How it applies.** The app uses "Fremont High School", "Fremont ASB", the Firebird mascot and logos, and FUHSD material (bell schedules, the club slides). Those belong to the Fremont Union High School District. The App Store shows the seller name under the app title. If the seller is a parent's personal name (individual account), the reviewer sees a private person publishing an app that looks like a school's app. This is one of the most common rejections for school, city and club apps: reviewers ask for proof that the seller is the organization or is authorized by it.

**Fix.**
- Best: publish under an account owned by FUHSD (see the ACCOUNT section). Then the seller name matches the school and this risk mostly goes away.
- If a parent's individual account is used, attach a permission letter in App Review Information (the attachment field) and paste its text in the review notes. The letter should be on FUHSD or Fremont High School letterhead, signed by the principal (or the district's communications or technology director), and say:
  1. Fremont High School and FUHSD give permission to the named seller (the parent's legal name, exactly as on the developer account) to publish "Firebird Hub" on the App Store.
  2. The app may use the names "Fremont High School", "Fremont ASB", the Firebird mascot and the school logos.
  3. The app is made by Fremont High School's ASB (Associated Student Body) and its ASB advisor supervises it.
  4. A school contact (name, title, school email, phone) Apple can reach to confirm.
  5. Date and signature.
- Keep the app description honest: "Made by Fremont High School ASB students" rather than "the official FUHSD app" unless the district publishes it.
- Use only the school's own logo and mascot art. No third-party characters or fonts you lack a license for (the Google Fonts used are open licensed).

---

## 2. Guideline 4.2 and 4.2.2 (minimum functionality, web wrappers)

**What it says.** 4.2: an app must be more than a repackaged website; it should be useful, unique and "app-like". 4.2.2: apps should not mainly be web clippings, content aggregators or link collections.

**How it applies.** Firebird Hub already runs as a website (firebirdhub.vercel.app) and much of it shows data from the Events sheet and fremontasb.org. A reviewer who sees a web view with the same screens as the site can reject under 4.2. Forum reports show that adding one or two native features (location, clipboard, share) was sometimes not enough on its own; what passes is an app whose main tasks work better as an app.

**Fix.**
- Bundle all HTML, CSS and JS in the app (already planned). Never point the web view at the live site.
- Make the native features part of the main tasks, not extras:
  - Local notifications: "Class ends in 5 minutes", "Your period starts", game and event reminders the student sets with one tap from a card. These run on the device, work offline and are the clearest "not a website" feature.
  - Offline: the bell schedule, today's period, next-up countdown, last good events, sports and clubs all work in airplane mode.
  - Share sheet on events and games, haptics on taps and quiz answers, an app icon and launch screen that match the app.
  - Optional later: a Home Screen widget ("Now: Period 3, ends 10:45") through a small native WidgetKit extension. A widget is the strongest single answer to 4.2 for a schedule app.
- Remove web habits: no browser-style links that leave the app for core screens, no "open in browser" banners, no "Add to Home Screen" text, no website footer.
- Say it in the review notes: list each native feature and where to see it (see section 6).
- If rejected under 4.2, reply in App Store Connect asking which part they see as web-only, and point to the notifications and offline schedule.

---

## 3. Guideline 5.1.2(i) (sharing personal data with third-party AI)

**What it says.** Since the 2025-11-13 update, 5.1.2(i) says apps must clearly disclose where personal data goes, naming third-party AI, and get the user's explicit permission before sharing it.

**How it applies.** Ask Felipe sends the question, the last few messages, a random device code (`client`), the language and, for assignment questions, Schoology items (title, due date, short description) to `api/ask.js`, which sends them to Google Gemini. The text a student types can contain personal data. The app has a notice paragraph today, but a notice is not explicit permission.

**First choice for v1: no Gemini at all.** The Gemini API Additional Terms (read 2026-12-11 at https://ai.google.dev/gemini-api/terms, "Age Requirements") say the API must not be used in an app "likely to be accessed by individuals under the age of 18". That applies on the paid tier too, so a paid key does not fix it. Ship Felipe in a mode where the iOS app's questions are answered only on the phone and from the server's data answers (`api/_felipe/dataanswer.js`), with no Gemini call. That mode does not exist yet: it needs a request flag from the iOS app (or a separate endpoint) that `api/ask.js` honors, because turning Gemini off for everyone would also change the website. With no third-party AI, 5.1.2(i) consent is not needed, but the in-app notice (`index.html` line 481) must stop saying questions go to Gemini.

**If a third-party AI is ever used (consent UI).**
- Before the first question that would go to the server, show a native-feeling sheet (not a browser `alert`):
  - Title: "Before you ask Felipe"
  - Body in plain words: what is sent (your question, your last few messages, and for assignment questions the matching Schoology items), who gets it (Google's Gemini AI, through ASB's server on Vercel), what is kept (general answers up to 6 hours, no names), and what is not (ASB does not save or read questions). Link to the privacy policy.
  - Two equal buttons: "Allow and continue" and "Not now". "Not now" keeps the answers Felipe makes on the phone (bells, periods, next event) and the rest of the app working.
- Store the choice; add a setting in More to turn it off again ("Let Felipe use Google AI").
- Separate yes for Schoology items: ask once the first time an assignment question would send them.
- Never send the typed first name or the contact form email to Felipe (the current request body doesn't; keep it that way).
- Mirror the same wording in the privacy policy and the App Privacy label (section 5).

---

## 4. Guideline 2.5.2 (apps must be self-contained; no downloaded code)

**What it says.** Apps may not download or run code that adds or changes features after review.

**How it applies.** `vision.js` loads Transformers.js from `cdn.jsdelivr.net` at run time (and the CLIP model weights). The library is executable JavaScript fetched from the internet. In v1 that code never runs: the Spirit Wear form and its Fit Check show only when `CONFIG.apiUrl` is set, and it is empty. The guideline itself has no WebKit exception; the Apple Developer Program License Agreement does allow interpreted code run by WebKit as long as it doesn't change the app's main purpose, which is why web-based apps that load scripts usually pass. So the real risk is low, and the larger issue is shipping a dormant feature (section 7). The Google sign-in script is not loaded in the iOS build since ff8a2ca (`initGoogleSignin` returns early when `NATIVE`).

**Fix.** For the iOS build, either bundle the Transformers.js file inside the app or leave `vision.js` and the Spirit Wear form out of the iOS copy (`ios-app/build-www.mjs` still copies `vision.js`). Model weights are data, but ask before downloading them (section 10). Fonts from Google Fonts are not code, but bundling them makes the app work offline and removes a third-party request; do it.

---

## 5. Guideline 5.1.1 (privacy policy, consent, data minimization, permissions) and the App Privacy label

**What it says.** 5.1.1(i): a privacy policy linked both in App Store Connect and inside the app, saying what is collected, how, why, who it is shared with, how long it is kept and how to ask for deletion. 5.1.1(ii): consent before collecting data and clear purpose strings. 5.1.1(iii): only ask for what the feature needs. 5.1.1(iv): don't push people into permissions; offer another way when they say no.

**How it applies and what Firebird Hub collects** (data that leaves the phone):
- Contact form: name, the email the student types, message (to the Events sheet's private Contact tab through fremontasb.org).
- Felipe: questions, up to 6 recent messages (500 characters each), language, a random app code (`fh_felipe_cid`), optional Schoology items (to Vercel; then Google Gemini unless v1 ships without it). The server also counts questions per IP address (kept as a hash).
- Fonts and club slides: until the fonts are bundled, every launch asks `fonts.googleapis.com` for them; opening the club info slides loads a Google Slides embed from `docs.google.com`. Neither sends anything the student typed, but Google sees the device's IP address.
- Schoology: the student's private iCal link, sent in a request to `api/schoology.js`, not logged or stored.
- Weather (Open-Meteo) and data feeds: no personal data, only the device's IP address, like any request.
- Stays on the phone only (not "collected" in Apple's sense): the typed first name, saved Schoology list, settings, cached data.

**Fix.**
- Write an app privacy policy page (for example fremontasb.org/privacy with an "iOS app" section, or a separate /app-privacy page) covering the list above, Google Gemini by name, Vercel as host, retention (6-hour answer cache; contact messages until ASB deletes them), and a contact email (fremonthighschoolasb@gmail.com) for questions and deletion of contact-form messages. Link it in App Store Connect and from More in the app.
- Fix the Privacy page wording that still describes Google sign-in for the website if it would confuse an app reviewer, or give the app its own section.
- App Privacy label in App Store Connect: use the full answer tables in LISTING.md section 9, which are the single source for the label. In short: Contact Info (name, email) and User Content (customer support) linked, for App Functionality; Other User Content (Felipe questions) and Identifiers (the random app code) not linked; no tracking, no ads, no analytics.
- Purpose strings: `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription` are already in `ios-app/ios/App/App/Info.plist`; notifications use the system prompt, asked only when the student taps "Remind me" or turns on the morning note.
- Privacy manifest: Capacitor and its plugins ship their own `PrivacyInfo.xcprivacy` (the Capacitor one is in the build output). The app target has none yet (`ios-app/ios/App/App/` has no `PrivacyInfo.xcprivacy`); add one with `NSPrivacyTracking` false, no tracking domains, and the collected data types, and check whether App Store Connect flags any required-reason API on upload.

---

## 6. Guideline 2.1 (app completeness) and the review notes

**What it says.** Submit a finished, working app with no placeholder text or dead links. Give the reviewer what they need to see every feature (a demo account, or a working demo mode), and explain anything they might not find.

**How it applies.** Parts of the app depend on things a reviewer can't do: a Schoology account, a school day in progress, a spirit week, a home game this week. Some screens may look empty on review day (no events, winter break, the Spirit Wear "opens during spirit weeks" card).

**Fix.**
- Every screen has a filled or clearly worded empty state, no "coming soon", no broken links (check the club Instagram, Gmail compose and slides links inside the app).
- Gmail compose links (`mail.google.com/...`) open in Safari on iOS; use `mailto:` on iOS where the Mail app exists, or the share sheet.
- Review notes: the ready-to-paste text is in LISTING.md section 11; keep only one copy so they never disagree. It covers:
  - Who made it: "Firebird Hub is the student app of Fremont High School's ASB (student government) in Sunnyvale, California." Name the adult account holder or advisor as contact. (Don't give a user count unless there is a real number to back it.)
  - No sign-in needed; every feature works without an account.
  - Native features and where to find them, as built: "Remind me" on Home event and game cards, the Morning schedule note in More > Settings, offline (turn on airplane mode, the schedule and last loaded events still work), haptics. Add class-ending alerts and the share sheet only once they are in the build.
  - Ask Felipe: try "What period is it?" (answered on the phone) and "When is the next home game?". Say whether any outside AI is used (v1 plan: none).
  - Schoology: needs a school Schoology calendar link, so the reviewer can't test it with their own account; provide a test iCal link from a teacher test course if possible, or a short screen recording attached to the submission.
  - The contact form goes privately to ASB officers; nothing is published to other users.
  - Permission letter attached (section 1).
- Test on a real iPhone and the oldest supported iOS before submitting; crashes and blank screens are the top 2.1 reasons.

---

## 7. Guideline 2.3.1 (hidden or undocumented features)

**What it says.** Don't include hidden, dormant or undocumented features; everything should be visible to review and described.

**How it applies.** The bundle would contain Fire Bucks code (`FEATURES.fireBucks = false`), `teacher.html` (a staff console), a Spirit Wear form that turns on by date and `CONFIG.apiUrl`, and the GIS sign-in code. A feature that switches on later by remote config can look like a hidden feature.

**Fix.** Build the iOS bundle from a clean copy. `ios-app/build-www.mjs` already leaves out `teacher.html`, `api/` and the marker files; it still copies `vision.js` and the Fire Bucks code inside `app.js`. Either ship Spirit Wear on (and describe it) or remove it from v1. Any feature that turns on by date should be described in the review notes ("Spirit Wear opens during spirit weeks").

---

## 8. Guideline 2.3 (accurate metadata)

**What it says.** 2.3.3: screenshots show the app in use. 2.3.6: answer the age rating honestly. 2.3.7: app name 30 characters or fewer, no keyword stuffing or other apps' names. 2.3.8: art suitable for 4+; words like "For Kids" are reserved for the Kids category. 2.3.10: don't mention other platforms.

**How it applies and fix.**
- Name, subtitle, keywords, category, URLs and screenshots: use LISTING.md sections 1 to 12 (name "Firebird Hub: Fremont ASB", 25 characters; subtitle "Fremont High bells and events", 29; secondary category Productivity). The home-screen name under the icon stays "Firebird Hub" (`CFBundleDisplayName`).
- Screenshots: real captures of the app (6.9-inch iPhone size required). Fictional names only (2.3.9).
- Description: plain full sentences, no "Android", "web app" or "PWA"; describe only features in the submitted build.

---

## 9. Age rating questionnaire (the 2025 tiers and the 2026 descriptors)

**What changed.** Since July 2025 the ratings are 4+, 9+, 13+, 16+ and 18+, and the questionnaire covers in-app controls (parental controls, age assurance), capabilities (unrestricted web access, user-generated content, messaging and chat, advertising, and since later social media), medical or wellness topics, and violence. Answers were due by 2026-01-31. Starting 2026-11-16 two more descriptors were added (Shared Location; Dating and Relationships, which includes AI companions with romantic or sexual content and forces 18+); all apps must answer them by 2027-01-12. Apple tells developers to count AI assistants and chatbots when judging how often sensitive content can appear. There is no separate "AI chatbot" question.

**How it applies and suggested answers.**
- Unrestricted web access: No, as long as outside links open in Safari or SFSafariViewController and the app has no free browser. (Yes would make it 16+.)
- User-generated content: No (the contact form is private, not distributed). Messaging and chat: No (Felipe is not a person, and there is no student-to-student chat). Social media: No. Advertising: No. Shared Location: No (the weather line uses a fixed Sunnyvale location; confirm the app never asks for location).
- Medical or treatment information: None, and Health or Wellness Topics: No, as long as Felipe refuses medical advice beyond pointing to the nurse, counselors and hotlines (its crisis replies give 988, 741741, Childhelp and 911). If App Review disagrees, answer Infrequent.
- Mature themes, violence, gambling, dating: None. Felipe's prompt must refuse romantic or sexual role-play so "Dating and Relationships" stays No.
- Contests: No. The spirit points standings are a class ranking with no entries or prizes in the app. (This matches LISTING.md section 10; if App Review reads it as a contest, Infrequent still keeps the rating low.)
- Expected result: 4+. With Gemini off in v1, Felipe answers only school topics from fixed data, which supports 4+. Whether App Store Connect lets you pick a higher rating than the calculated one in the current questionnaire was not confirmed; check the form before planning on it.
- The full answer list is in LISTING.md section 10. It must also answer the two descriptors added in November 2026 (Shared Location: No; Dating and Relationships: No).

---

## 10. Guideline 4.2.3(ii) and 2.5.6 (first-run downloads, web browsing)

- 4.2.3(ii): if the app downloads large resources, tell the user the size and ask first. The CLIP model for the Fit Check is roughly 90 to 150 MB plus the WebAssembly runtime (an estimate for `Xenova/clip-vit-base-patch32` q8; measure it on a device). Fix: download only after a tap, with "This downloads about XX MB once", or ship without the Fit Check.
- 2.5.6 and the age rating: outside links (Instagram, club forms, athletics pages) should open in Safari or SFSafariViewController (Capacitor Browser plugin), not inside the app's web view. Done in `ios-app/native/native.js` (click handler and `window.open` override), once its syntax error is fixed.

---

## 11. Guideline 1.2 (user-generated content)

**What it says.** Apps with user content shared with other users (and AI content-creation apps) need filtering, reporting, blocking and published contact information.

**How it applies.** The contact form sends private messages to ASB; nothing is shown to other students. Felipe's answers are shown only to the person asking. So 1.2 should not apply. Fix: say so in the review notes, keep published contact information (support URL and ASB email) in the app, and keep Felipe's safety rules (crisis route, refusals) so a reviewer probing it doesn't get harmful output. If a reviewer treats Felipe as an AI content generator, a "Report this answer" link that emails ASB covers the reporting part.

---

## 12. Guideline 4.8 (login services)

**What it says.** An app that uses a third-party login (such as Google) as its main account method must also offer an equal private option (for example Sign in with Apple), with exceptions, including education apps that require an existing school account.

**How it applies.** v1 has no sign-in, so 4.8 doesn't apply. If school Google sign-in returns later (through `ASWebAuthenticationSession`, since GIS doesn't run in WKWebView), limit it to `student.fuhsd.org` accounts and say in the review notes that it is the school's account system; that fits the education exception. If any non-school Google account can sign in, add Sign in with Apple.

---

## 13. Guideline 5.1.1(v) (account sign-in and deletion)

**What it says.** Apps should work without a login when possible, and any app that lets people create accounts must let them start deleting the account inside the app.

**How it applies and fix.** No accounts in v1, so in-app deletion isn't required. The build already has a "Clear my info" button in the name and Schoology dialog (it clears the first name and the Schoology link and list); settings, reminders and caches stay until the app is deleted, which is fine. Add a line in the privacy policy on how to ask ASB to delete contact-form messages. If sign-in is ever added, add real account deletion.

---

## 14. Guideline 5.2.2 (third-party services)

**What it says.** If the app uses a third-party service, you must be allowed to under that service's terms, and be ready to show it.

**How it applies.** Schoology (the student's own iCal feed), Google Slides embed, Google Sheets (through the website proxy), Open-Meteo, Google Gemini, Google Fonts.
- **Gemini (checked 2026-12-11):** the Gemini API Additional Terms forbid using the API in an app "directed towards or is likely to be accessed by individuals under the age of 18", on paid and unpaid tiers alike. On the unpaid tier Google also uses prompts to improve its products and human reviewers may read them. A paid key fixes the second point, not the first. Ship v1 without Gemini (section 3). Other options, such as Google Cloud Vertex AI or another provider whose terms allow school use, need their own terms check and a district decision.
- **Open-Meteo:** its free API is meant for non-commercial use and asks for attribution (the data is licensed CC BY 4.0, per its terms page; recheck before launch). The app shows no credit today. Add a small "Weather: Open-Meteo.com" line in More or under the weather line.
- Don't show the Schoology or PowerSchool logos. In App Store Connect, answer the Content Rights question "Yes, it contains third-party content" and that you have the rights to use it.

---

## 15. Notifications (4.5.4 and 5.1.2(i))

Ask for notification permission only when the student taps a "Remind me" or turns on class alerts, not at launch, and never make the app depend on it. Use notifications only for reminders the student chose; no promotional pushes without separate opt-in.

---

## 16. Kids category (1.3) and children's data (5.1.4)

Do not opt into the Kids category. It forbids outside links and third-party data sharing without a parental gate, and once chosen you must keep following its rules. The audience is high school students (about 14 to 18). Don't use "for kids" wording (2.3.8). Under-13 users are not targeted, so COPPA parental consent is not expected, but the privacy policy should say the app is for Fremont High School students.

---

## 17. Export compliance (encryption)

The app only uses Apple's built-in HTTPS (WebKit and URLSession) and no custom encryption. `ITSAppUsesNonExemptEncryption` = NO (`<false/>`) is already in `ios-app/ios/App/App/Info.plist`; with it, App Store Connect skips the encryption questions on every upload and no export documents are needed. Set it to YES only if a custom crypto library is ever bundled.

---

## 18. Apps meant for one organization (Unlisted distribution)

App Review sometimes rejects apps whose audience is a single company, school or club and points them to Unlisted or Custom App distribution (these rejections are usually cited under the Business section, 3.2; the exact wording was not rechecked today). Firebird Hub needs no login and is useful to families and visitors too, and FUHSD's public "Lynbrook High School" app shows school apps do get listed. Still, the safe move is to request Unlisted distribution in the first submission (section on Unlisted below) and to say in the review notes who the app is for. Custom App distribution through Apple School Manager doesn't fit, because students use their own phones.

## 19. iPhone-only apps still run on iPad

The project is iPhone only (`TARGETED_DEVICE_FAMILY = 1`), so iPad screenshots aren't needed, but the app still runs on iPads in iPhone compatibility mode and reviewers sometimes test there. Open it once on an iPad simulator and check that nothing is cut off.

---

## Other current technical requirements

- Build with Xcode 26 or later and the iOS 26 SDK (required for uploads since April 2026 per Apple's upcoming requirements page).
- Deployment target: the Xcode project sets iOS 16.0 (`IPHONEOS_DEPLOYMENT_TARGET`), with Capacitor 9 (`ios-app/package.json`). The claim that uploads have needed a target of iOS 13 or later since 2026-09-09 was not confirmed today; 16.0 is above it either way.
- EU: as a free app with no payments, you can declare "not a trader" under the DSA or skip EU storefronts.

Sources for the ranked sections:
- App Review Guidelines (last updated 2026-10-16): https://developer.apple.com/app-store/review/guidelines/
- Updated App Review Guidelines news (2025-11-13, 5.1.2(i) and third-party AI): https://developer.apple.com/news/?id=ey6d8onl
- TechCrunch on the 5.1.2(i) change: https://techcrunch.com/2025/11/13/apples-new-app-review-guidelines-clamp-down-on-apps-sharing-personal-data-with-third-party-ai
- Age ratings values and definitions: https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/
- Updated age ratings (2025-07-24, AI assistants and chatbots note): https://developer.apple.com/news/?id=ks775ehf
- New age rating descriptors (posted 2026-11-02, due 2027-01-12): https://developer.apple.com/news/?id=yxkh08us
- Upcoming requirements (Xcode 26, iOS 13 minimum, age ratings): https://developer.apple.com/news/upcoming-requirements/
- Offering account deletion in your app: https://developer.apple.com/support/offering-account-deletion-in-your-app/
- Encryption export compliance: https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations
- Unlisted app distribution: https://developer.apple.com/support/unlisted-app-distribution/
- Developer reports of 4.2 rejections for wrappers: https://developer.apple.com/forums/thread/812889 and https://developer.apple.com/forums/thread/786954

---

# ACCOUNT: who enrolls in the Apple Developer Program

## The age rule

To enroll, a person must have an Apple Account with two-factor authentication and be the legal age of majority where they live (18 in California). A student under 18 cannot enroll in his own name. Apple's enrollment page says that a parent or guardian can enroll with their own Apple Account and share it with the minor. The same rule applies to the person who enrolls an organization: they must be an adult with legal authority to sign for it.

Sources: https://developer.apple.com/help/account/membership/program-enrollment/ and https://developer.apple.com/programs/enroll/

## Option A: a parent enrolls as an individual

- **How:** the parent enrolls with their own Apple Account and legal name. The parent is the Account Holder and the seller; the App Store shows the parent's legal name as the seller. The parent accepts the agreements. The student builds and uploads under the parent's supervision.
- **Cost:** USD 99 per year (no fee waiver for individuals).
- **Time:** usually 1 to 2 days after paying; Apple asks to contact support if no confirmation arrives in 24 hours.
- **Pros:** fastest, no school paperwork to start.
- **Cons:** the parent's name appears as the seller of a school-branded app, which is the top risk in section 1 (5.2.1). Needs the permission letter. The app belongs to the family, not the school, so when the student graduates the app must be transferred (App Store Connect app transfer to the school's account later is possible but needs that account to exist). The parent is responsible under the agreements, and tax forms are in the parent's name even for a free app.

## Option B: the school district enrolls as an organization

- **Who:** FUHSD (the legal entity; Fremont High School and its ASB are not separate legal entities, so they cannot enroll on their own). The person enrolling must have authority to bind the district (for example the district technology director, or someone they authorize).
- **Requirements:** a work email on the district domain (fuhsd.org), the district's public website (fuhsd.org), and a D-U-N-S number. Government organizations don't need a D-U-N-S number; a public school district may qualify as government, otherwise it needs one registered to the district.
- **D-U-N-S time:** free; up to 5 business days from Dun & Bradstreet, plus up to 2 business days before Apple can see it. Many districts already have one, which Apple's lookup tool finds.
- **Fee:** USD 99 per year, or free with the fee waiver: accredited educational institutions, recognized nonprofits and government entities qualify if they don't sell paid apps or in-app purchases. Request the waiver during enrollment.
- **Time:** Apple's verification call and review usually take several days to 2 weeks after D-U-N-S is in place; the real long step is getting district approval (privacy review, legal, IT), often weeks.
- **How the student works in it:** the district's Account Holder adds the ASB advisor as Admin or App Manager in App Store Connect. Apple's pages don't clearly say whether a minor can be a team member; the safe path is for the advisor (an adult) to hold the role, and either upload builds through an App Store Connect API key the advisor creates for the project, or have the advisor upload from Xcode. Check with Apple Developer Support before adding a student under 18.
- **Pros:** the seller name is "Fremont Union High School District", which matches the app, so the 5.2.1 risk is mostly gone. The app stays with the school after the student graduates. Free with the waiver. **FUHSD is already enrolled:** the App Store lookup for the "Lynbrook High School" app (id 1530326385, checked 2026-12-11) shows seller "Fremont Union High School District", developer id 1444934578, last updated 2026-10-05. So the ask is to publish under that existing account, not to enroll.
- **Cons:** slowest; needs district staff to agree and to stay as Account Holder. The district will likely want its own privacy review of Felipe and Gemini.

## Option C: a nonprofit (for example a parent club or booster foundation) enrolls

If Fremont has a registered 501(c)(3) (PTSA or booster foundation) with its own website and D-U-N-S number, it could enroll as an organization and get the nonprofit fee waiver. The seller name would be that nonprofit, which is closer to the school than a parent's name but still needs the school's permission letter. Middle ground in speed.

## Unlisted distribution (works with any option)

If Apple sees the app as only for one school, it can be published as an unlisted app: it goes through normal App Review, but it doesn't appear in search, and students open it from a link (for example on fremontasb.org and in morning announcements). Request it through Apple's request form (linked on the page below) and mention it in the review notes. Unlisted apps still meet every guideline, 4.2 included; it answers the "one organization" concern in section 18, not the web-wrapper concern.

Source: https://developer.apple.com/support/unlisted-app-distribution/

## Recommendation

1. **Ask FUHSD first (Option B), through the ASB advisor and the principal.** The district already has an Apple Developer account (it publishes the Lynbrook High School app). Ask to publish Firebird Hub under it with the advisor as App Manager; that is the fastest and cleanest path.
2. **Start the permission letter now** (section 1), because every option needs it or something like it.
3. **Use Option A only as a fallback** if the district says no or is too slow, with the permission letter attached and the app described as made by Fremont ASB students. Plan to transfer the app to a school account before the student graduates.
4. While the account is being set up, the build, privacy policy, consent sheet, screenshots and review notes can all be finished, so submission happens the day the account is ready. App Review itself usually takes about a day for most submissions; plan for one rejection and fix round.

Sources for the ACCOUNT section:
- Program enrollment requirements: https://developer.apple.com/help/account/membership/program-enrollment/
- Enrollment overview (parent or guardian for minors): https://developer.apple.com/programs/enroll/
- Fee waivers: https://developer.apple.com/help/account/membership/fee-waivers/
- D-U-N-S numbers: https://developer.apple.com/support/D-U-N-S/
- Developer forum thread on minors and parent accounts: https://developer.apple.com/forums/thread/836110
- Unlisted app distribution: https://developer.apple.com/support/unlisted-app-distribution/
