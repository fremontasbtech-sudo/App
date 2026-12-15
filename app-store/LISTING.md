# Firebird Hub: App Store Connect listing (iOS v1)

Written 2026-12-11 from the code in `Not on Drive/App/FirebirdHub` (index.html, app.js, vision.js, api/*.js) and the website Privacy page (`fremontasb-site/src/pages/Privacy.jsx`, last changed in 74cf477, live at https://www.fremontasb.org/privacy). Every field below is ready to paste; character counts were checked with a script. Items marked **Decide** need Abir or the account holder. Edited in a review pass on 2026-12-11 09:40 PT against App commit ff8a2ca; CRITIC.md lists every change and what is still uncertain. **Updated 2026-12-11 10:05 PT for the build that ships: App 1efb379, website 2d2b6bc. Everything a developer can do is done; what is left is in SUBMIT-STEPS.md.**

---

## 0. Read first: 4 things that can block approval

1. **Who publishes the app.** The Apple Developer Program needs an adult (18 or older) with legal authority, and App Review rejects apps that use an organization's name and logo when an unrelated individual publishes them (guideline 5.2.1, and 4.1). **FUHSD already has an Apple developer account:** "Fremont Union High School District" publishes the "Lynbrook High School" app (https://apps.apple.com/us/app/lynbrook-high-school/id1530326385, seller id 1444934578, updated 2026-10-05). Best path: ask the ASB advisor to ask FUHSD to publish Firebird Hub under that account, with the advisor as App Manager. Whether Abir (under 18) can be added as a user in App Store Connect is not clear from Apple's pages; ask Apple Developer Support or the district before planning on it, and otherwise the advisor uploads the builds. Fallback: an adult (the advisor or a parent) enrolls as an individual, pays USD 99 a year (fee waivers are only for organizations), appears as the seller under their own legal name, and attaches a signed letter from the principal allowing the app to use the Fremont name and Firebird logo (REVIEW-RISKS.md section 1).
2. **Ask Felipe and Gemini's age rule.** The Gemini API Additional Terms (checked 2026-12-11 at https://ai.google.dev/gemini-api/terms) say the API must not be used in an app "directed towards or is likely to be accessed by individuals under the age of 18", and on the unpaid tier Google may use prompts to improve its products and human reviewers may read them. Firebird Hub is for high school students, so the AI part of Felipe breaks those terms (HANDOFF item 21d). The age rule applies on the paid tier too, so a paid key does not fix it. Recommended for iOS v1: ship Felipe in **data-only mode** (on-phone answers plus the server's answers made from the data, with no Gemini call) until the district approves an AI provider whose terms allow student use. **Done (App 8b75848 and 1efb379):** the iOS app sends `ai:false`, and `api/ask.js` then answers only from the school data, never calls Gemini, never caches the answer and gets no app id, so nothing is counted or kept. The website's Felipe is unchanged. The label to enter is the first table in section 9.
3. **Consent before AI (guideline 5.1.2(i)).** Not needed for v1, since the iOS app sends nothing to an AI. If a later version sends any Felipe question still goes to Gemini, the app must say so and get a clear "OK" before the first question is sent (a one-time sheet: "Some questions are sent to Google's Gemini AI to write an answer. Don't type private information." with Continue and Not now). The small hint in More is not enough.
4. **Minimum functionality (guideline 4.2).** A web app in a wrapper is the most common rejection. The native pieces must be real and easy to find in review: game and event reminders and class-ending alerts (local notifications), haptics, the share sheet, offline data, and no browser-looking UI (no address bar, no "Add to Home Screen" text, links open in Safari or an in-app Safari sheet).

### Build checks before upload
Status as of App commit ff8a2ca and website commit 127e63d (2026-12-11 09:34 PT).

Done:
- Felipe and Schoology call `API_BASE + "/api/..."` (`https://firebirdhub.vercel.app` in the app), and `capacitor://localhost` is in `ALLOWED_ORIGINS` in `api/ask.js` and `api/schoology.js`. The live preflight for `www.fremontasb.org/api/contact` returns `Access-Control-Allow-Origin: capacitor://localhost` (checked 09:33 PT). The live preflight for `/api/ask` could not be checked from this Mac (its network filter blocks firebirdhub.vercel.app); check it from another network.
- Google sign-in is off in the app (`initGoogleSignin` returns early when `NATIVE`); the dialog becomes "Your name and Schoology" with a first-name field, and Schoology connects without sign-in.
- `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` and `ITSAppUsesNonExemptEncryption` = NO are in `ios-app/ios/App/App/Info.plist`.
- iPhone only (`TARGETED_DEVICE_FAMILY = 1`), deployment target iOS 16.0.
- `ios-app/build-www.mjs` copies only the app files (no `api/`, `teacher.html` or marker files).
- Notification permission is asked only when the student taps "Remind me" or turns on the morning note.

Also done since then (App 8b75848, ab74cc5, 1efb379; website 127e63d, 59995a2, 2d2b6bc):
- `native.js` syntax error fixed; `build-www.mjs` now runs `node --check` on every script and stops the build on an error.
- Felipe data-only mode on iOS; the in-app notice, placeholder and suggestion chips no longer mention AI or homework.
- Privacy and Contact links in More; Open-Meteo credit by the weather line.
- Fonts bundled (`ios-app/native/fonts`); the build fails if a Google Fonts link is left.
- `vision.js` is left out of the iOS bundle (Spirit Wear is off), and the build fails if any script loads code from the internet (guideline 2.5.2).
- `PrivacyInfo.xcprivacy` in the App target (no tracking, no tracking domains).
- Share and Remind me on Sports cards and Home cards, reminder ids shared between both, haptics, offline copies of all live data.
- Website Privacy and Download App pages describe the iPhone app (section 13 done).
- Unsigned Release build for real iPhones succeeds (`xcodebuild -configuration Release`, 2026-12-11 10:00 PT) and contains the privacy manifest and only the app files.
- `ios-app/release.sh <TEAM_ID>` archives, signs and uploads in one command once an Apple account is signed in to Xcode.

---

## 1. App name (30 max)

```
Firebird Hub: Fremont ASB
```
25 characters. No other App Store app is named "Firebird Hub" (iTunes search, 2026-12-11).

## 2. Subtitle (30 max)

```
Fremont High bells and events
```
29 characters.

## 3. Promotional text (170 max)

```
Turn on the morning schedule note to know which bell schedule runs each school day, and tap Remind me on a game or event on Home so you don't miss it.
```
150 characters. Promotional text can be changed any time without a new review; swap it each season. (The earlier draft pointed at finals week, Dec 15 to 18, which will be over before the app can be approved.)

## 4. Description (4000 max)

```
Firebird Hub is the student app for Fremont High School in Sunnyvale, California. It is made by students in ASB, Fremont's student leadership class, so you can check your school day quickly: what period it is, when the bell rings, what's happening this week and how your class is doing in spirit points.

You don't need an account. Open the app and it's ready to use.

TODAY
The Home screen shows today's date, the current period, a countdown to what's next and the events coming up in the next 30 days, including no-school days, rallies and senior nights. A short weather line for Sunnyvale is there too.

BELL SCHEDULES
The Schedule tab has the Monday, A day and B day schedules, plus special weeks like finals. The live clock follows the official 2026-27 FHS bell schedule and knows which days swap. Turn on the morning schedule note in Settings, and your phone tells you at 7:15 AM on each school day which schedule runs and when your first class starts.

SPORTS
See upcoming Firebird games, meets and matches for the teams in season, with home or away, the level, and the score once a game is over. Featured games and senior nights are marked, so you can plan to come out and cheer. Tap Remind me on any game or event, and your phone will let you know before it starts, or tap Share to send it to a friend.

SPIRIT POINTS
Follow the class spirit points standings and watch the race on a chart. The How points work section explains how classes earn points at rallies and spirit events.

CLUBS
Search more than 70 Fremont clubs by name or category, read what each one does, and find out how to reach them. Not sure where to start? The Find your club quiz asks 4 short questions and suggests up to 3 clubs that fit you. Key club dates, like check-ins and club fairs, are listed too.

MORNING ANNOUNCEMENTS
Read the latest morning announcements, summed up in short points.

ASK FELIPE
Felipe the Firebird answers questions about school life, like "What period is it?", "When is the next home game?" or "Which clubs meet at lunch?" Felipe helps you understand and plan, and won't write graded work for you.

SCHOOLOGY ASSIGNMENTS
If you'd like, you can add your personal Schoology calendar link to see your upcoming assignments and due dates in the app. The link is kept only on your phone.

TELL ASB ANYTHING
Have an idea, a question or a concern? Send a message to ASB from the More tab, and an ASB officer will reply to the email you give.

ALSO
The app works in English and Spanish, has a larger text option, and keeps the last schedule, games and events it loaded, so you can still check them without a connection.

Firebird Hub is built by the ASB Tech Commission at Fremont High School, part of the Fremont Union High School District. For exact dates and times, always follow what the school posts.

Questions or ideas? Email fremonthighschoolasb@gmail.com. Go Firebirds!
```
2,858 characters (checked with a script on 2026-12-11). It names only what the build has (checked against App 1efb379): Remind me and Share on Home and Sports cards, the morning schedule note, data-only Felipe. Never list a feature that isn't in the build.

## 5. Keywords (100 max, comma separated, no spaces)

```
fhs,sunnyvale,fuhsd,bell schedule,high school,spirit points,clubs,sports,events,period,student,rally
```
100 characters. Words already in the name (firebird, hub, fremont, asb) are left out, since Apple indexes the name anyway.

## 6. Category

- Primary: **Education**
- Secondary: **Productivity** (schedule, alerts and assignments)

## 7. URLs (checked 2026-12-11)

| Field | URL | Notes |
|---|---|---|
| Support URL | https://www.fremontasb.org/contact | Route exists in `src/App.jsx`; page shows the contact form, the ASB email and the school address. |
| Marketing URL | https://www.fremontasb.org/download-app | Route exists. Copy updated for the iOS app on 2026-12-11 (website 59995a2). Putting the App Store link on it is a launch step; do it only on Abir's go. |
| Privacy Policy URL | https://www.fremontasb.org/privacy | Route exists. Covers the iPhone app since 2026-12-11 (website 59995a2, 2d2b6bc): no AI, no sign-in, no tracking, Schoology, weather, reminders, slides. |

The site is a single-page app, so every path answers 200; the routes were checked in the router, not by status code.

## 8. Copyright

- If FUHSD publishes: `2026 Fremont Union High School District`
- If the ASB advisor publishes: `2026 Fremont High School ASB`

(Apple adds the © sign; type only the year and the owner.)

---

## 9. App Privacy ("nutrition label")

Apple counts data as "collected" when it leaves the phone and is kept longer than needed to answer the request in real time, by ASB or by a service ASB uses. Tracking means linking it with other companies' data for ads or sharing with data brokers. **Firebird Hub does no tracking.** There are no ads, no analytics, no crash reporting SDK, no push server and no account.

### Enter this for iOS v1 (final, checked against App 1efb379)

| Apple data type | Collected? | Linked to identity? | Tracking? | Purposes | Why |
|---|---|---|---|---|---|
| Contact Info: Name | Yes | Yes | No | App Functionality | Tell ASB anything; ASB replies to the message. |
| Contact Info: Email Address | Yes | Yes | No | App Functionality | Same form; used only to reply. |
| User Content: Customer Support | Yes | Yes | No | App Functionality | The message text in Tell ASB anything. |
| Everything else | No | | | | Felipe questions reach `/api/ask` only to be answered from school data and are not kept, cached, counted or sent to any AI (`ai:false`, no app id). The Schoology link is used in real time only. Weather uses fixed school coordinates. Reminders are local. |

Apple will show: "Data Linked to You: Contact Info, User Content." No "Data Not Linked to You", no "Data Used to Track You". The two tables further down are the older drafts for a build that calls Gemini; ignore them for v1.

### What leaves the phone, by feature (from the code)

| Feature | Sent to | What is sent | Kept? | Label result |
|---|---|---|---|---|
| Ask Felipe, simple questions | Nowhere (`answerLocal` in felipe-core.js) | Nothing | No | Not collected |
| Ask Felipe, other questions | `firebirdhub.vercel.app/api/ask`, then Google Gemini | Question, last 6 messages (500 characters each), language, a random app id (`fh_felipe_cid`); for assignment questions, up to 12 matching Schoology items (title, type, due date, short description) | General answers cached up to 6 hours under a hash; daily counts kept under a SHA-256 of the id and of the IP for about a day; Google's unpaid tier may keep and use prompts to improve its products | Collected (see below) |
| Schoology calendar | `firebirdhub.vercel.app/api/schoology`, which fetches the student's `*.schoology.com` iCal feed | The student's private iCal link (POST body) | No: not logged or stored; the list is kept only on the phone (`fh_schoology_v1`) | Not collected (real-time use only) |
| Tell ASB anything | `www.fremontasb.org/api/contact`, saved in the private Contact tab of the Events sheet | Name, email, message | Yes, until ASB deletes it | Collected, linked |
| Weather | `api.open-meteo.com` | Fixed school coordinates (37.3688, -122.0363), not the phone's location; no location permission | No | Not collected |
| Live data (events, sports, spirit, clubs, announcements, scores) | `www.fremontasb.org/api/*` | Nothing about the student (plain GET requests) | No | Not collected |
| Spirit Fit Check | Model download from Hugging Face (library from jsDelivr until bundled) | Nothing about the student; the photo is checked on the phone | No | Not collected (Spirit Wear submit is off in v1: `CONFIG.apiUrl` is empty) |
| First name typed on device | Nowhere | Stays in local storage | No | Not collected |
| Reminders and the morning schedule note | Nowhere (local notifications) | Nothing | No | Not collected |
| Fonts (until bundled) | `fonts.googleapis.com`, `fonts.gstatic.com` | Nothing typed; Google sees the IP address | Google's own logs | Not collected by ASB; bundle the fonts so the question goes away |
| Club info slides (opened by the student) | `docs.google.com` embed | Nothing typed; Google sees the IP address and may set cookies in the embed | Google's own logs | Not collected by ASB; worth naming in the privacy policy |

### Answers to enter, if Felipe still calls Gemini

| Apple data type | Collected? | Linked to identity? | Tracking? | Purposes | Why |
|---|---|---|---|---|---|
| Contact Info: Name | Yes | Yes | No | App Functionality | Tell ASB anything form; ASB replies to the message. |
| Contact Info: Email Address | Yes | Yes | No | App Functionality | Same form; used only to reply. |
| User Content: Customer Support | Yes | Yes | No | App Functionality | The message text in Tell ASB anything. |
| User Content: Other User Content | Yes | No | No | App Functionality, Other Purposes | Felipe questions, recent chat lines and matching Schoology assignment items go to Gemini. "Other Purposes" because Google's unpaid tier may use them to improve its products. With a paid key, choose App Functionality only. No name or email goes with them. |
| Identifiers: Device ID | Yes | No | No | App Functionality | The random app id sent with Felipe questions, used only to count daily questions per student (kept as a hash for about a day). It identifies no one and is not the advertising id. |
| Everything else (Health, Financial, Location, Sensitive Info, Contacts, Emails or Text Messages, Photos or Videos, Audio, Gameplay, Browsing History, Search History, User ID, Purchases, Usage Data, Diagnostics, Other Data) | No | | | | Not sent off the phone, or used in real time only (Schoology link, weather). |

Summary Apple will show: "Data Linked to You: Contact Info, User Content." "Data Not Linked to You: User Content, Identifiers." No "Data Used to Track You."

### Answers to enter, if Felipe ships in data-only mode (recommended)

Same as above, except **remove "Other User Content: Other Purposes"** (keep Other User Content for App Functionality only, because questions still reach `/api/ask` and general answers are cached for up to 6 hours). If the app id is still sent for rate limits, keep Identifiers: Device ID.

### When the label must change
- Turning on Spirit Wear submissions adds Name, User ID or Other Data (student ID) and Photos or Videos, linked, App Functionality.
- Logging the Schoology link or Felipe questions anywhere makes them "collected".
- Adding Groq, Cerebras or OpenRouter, analytics, or push notifications needs a new label and Privacy page text first.

---

## 10. Age rating questionnaire

Apple's current questionnaire (ratings 4+, 9+, 13+, 16+, 18+). Expected result: **4+**. REVIEW-RISKS.md section 9 now gives the same answers (Contests No, Medical None).

| Question | Answer | Reason |
|---|---|---|
| Parental Controls | No | No in-app parental controls. |
| Age Assurance | No | The app doesn't check age. |
| Unrestricted Web Access | No | No in-app browser with an address bar. Outside links (athletics site, Instagram, forms) open in Safari or a Safari sheet; the only embedded page is ASB's own club info slides. |
| User-Generated Content | No | Students can't post anything other students see. Tell ASB anything goes privately to ASB. |
| Messaging and Chat | No | No student-to-student messaging. Felipe is an assistant with fixed school topics, not a chat with people. |
| Advertising | No | No ads. |
| Profanity or Crude Humor | None | |
| Horror or Fear Themes | None | |
| Alcohol, Tobacco, or Drug Use or References | None | |
| Medical or Treatment Information | None | |
| Health or Wellness Topics | No | The app has no health content. Felipe's only related reply is a safety message that points a student in distress to a trusted adult, school counselors, 988 and 741741; explain it in the review notes instead. If App Review disagrees, answer Yes (infrequent). |
| Mature or Suggestive Themes | None | |
| Sexual Content or Nudity / Graphic Sexual Content and Nudity | None | |
| Cartoon or Fantasy Violence | None | |
| Realistic Violence | None | |
| Prolonged Graphic or Sadistic Realistic Violence | None | |
| Guns or Other Weapons | None | Felipe treats weapon questions as safety questions and gives only crisis resources. |
| Simulated Gambling | None | |
| Gambling | No | |
| Contests | No | Spirit points are a class standing shown for school spirit; there are no prizes or entries. |
| Loot Boxes | No | |
| Made for Kids | No | The audience is high school students (about 14 to 18). |
| Shared Location | No | The app never asks for location; the weather uses the school's fixed coordinates. (Descriptor added in November 2026 per REVIEW-RISKS.md section 9; answer it when the form shows it.) |
| Dating and Relationships | No | No dating features; Felipe refuses romantic or sexual role-play. |

---

## 11. App Review notes (paste into "Notes")

```
Firebird Hub is the student app for Fremont High School (Sunnyvale, California, Fremont Union High School District). It is meant for the school's students and families, so we ask for Unlisted distribution. It is built by the school's ASB (student government) Tech Commission and shows the bell schedule, school events, sports, class spirit points, clubs and morning announcements. The data comes from ASB's own website, www.fremontasb.org.

No sign-in or account is needed. Every feature works right after opening the app, so no demo account is required.

How to see each feature:
1. Home: today's date, the current period, a countdown to the next item and the upcoming events list. Tap "Remind me" on an event or game in that list to see the notification permission request; the app then schedules a local notification for that event. (No-school days have no Remind me button.)
2. Schedule (bottom bar): the live bell schedule. Tap Today, Mon, A day, B day or Special to see the other schedules. Note: school is on break Dec 21 to Jan 1, and on weekends and breaks the Today view says there are no classes; tap A day to see a normal day.
3. Sports: upcoming games, meets and matches, with featured games and senior nights marked. Each card has Remind me (local notification) and Share (the iOS share sheet).
4. Spirit: class standings; tap "Show chart" for the animated standings.
5. Clubs: search the club list, or tap the gold "Find your club" button for a 4-question quiz.
6. Ask Felipe: the round Felipe button in the corner. Try "What period is it?", "When is the next home game?" or "Which clubs meet on Tuesday?" Felipe only answers school topics. It doesn't use AI: it answers from the school's own data on the phone and on our server, it doesn't send questions to any outside AI service, and the server doesn't keep them. If someone mentions self-harm, abuse or danger, it replies only with a short safety message pointing to a trusted adult, the school counselors, 988 and the Crisis Text Line.
7. Schoology (optional): students can paste their personal Schoology calendar (iCal) link to see their assignments. It needs a real FUHSD Schoology account, so we attached a screen recording of this flow. The link is used only to fetch the student's own calendar and is kept only on the phone.
8. More: "Tell ASB anything" sends a private message to ASB (name, email, message). Settings has Spanish, text size and the Morning schedule note (a local notification at 7:15 AM on school days saying which schedule runs). Privacy opens our privacy policy.
9. Your name and Schoology: the person button at the top. A first name typed there stays on the phone; "Clear my info" removes it and the Schoology link.

Offline: after one launch, turn on Airplane Mode and reopen the app; the schedule, events, games and standings still show from the last copy saved on the phone.

The app uses local notifications only (no push server), and it has no ads, analytics or tracking.

Contact for review questions: [ASB advisor or account holder name], [phone], fremonthighschoolasb@gmail.com.
```

Attach: a short screen recording of the Schoology connect flow (use a test student's feed and blur the link), and the school's permission letter if the app is not published under the FUHSD account. Fill the contact name and phone with the adult account holder's details (**Decide**).

---

**Schoology sign-in and grades are not in iPhone v1.** The web app has code for both (hidden until the district issues a key); on iPhone that code is switched off (`SGY_OAUTH` is false when `NATIVE`), so students only paste a calendar link. Before any iPhone version turns sign-in on, redo these: the privacy label (section 9: name, email, user ID, and grades and assignments if they reach our server beyond one request), the "no sign-in" lines in these review notes and the description, the website's Privacy page, a demo account or recording for App Review, in-app sign-out and data removal, and guideline 4.8 (login services). The district's approval has to cover the iPhone app too.

## 12. Screenshot shot list

Required size: **6.9-inch iPhone, 1320 x 2868 portrait** (PNG or JPEG, no transparency, 1 to 10 images). Apple scales these down for smaller iPhones. iPad screenshots aren't needed if the app is set to iPhone only.

How to take them: iPhone 17 Pro Max simulator (or another 6.9-inch model), app in English, the device clock set to a regular A day morning during school (for example a Tuesday in January 2027 at 9:40 AM), status bar cleaned with `xcrun simctl status_bar booted override --time 9:41 --batteryLevel 100 --cellularBars 4`. Use "Welcome, Firebird" (no real student name), no real Schoology data (use a test feed or a staged list), and no student faces. Captions go in a band above the phone screen, in the app's own style: paper background `#FBF6EC`, ink text `#271510`, Barlow Condensed, cardinal accent `#8F1106`, square corners, no gradients.

**Done 2026-12-15 (replaces the 2026-12-11 set, which had the wrong fonts):** 8 finished screenshots, 1320 x 2868, in `app-store/screenshots/` (upload in this order; `raw/` holds the plain simulator captures, `All 8 screenshots, preview.jpg` is a contact sheet, don't upload it). Taken from App efd12f9 on a fresh iPhone 18 Pro Max simulator, status bar set to the real time (1:04), Tuesday Dec 15 data, "Welcome, Firebird", no student names, faces or Schoology data. Use a fresh simulator for retakes, because the usual one can hold a real student's Schoology calendar.

| # | File | Screen |
|---|---|---|
| 1 | 01 Your school day at a glance.png | Home: date, weather, next up, morning announcements |
| 2 | 02 Never miss a game.png | Home: upcoming events with one reminder set, Share |
| 3 | 03 Know when the bell rings.png | Schedule: live countdown and today's bells |
| 4 | 04 Every Firebird game.png | Sports: Up next with Remind me and Share |
| 5 | 05 See which class is winning.png | Spirit: standings and chart |
| 6 | 06 Find your club.png | Clubs: search, categories, Find your club |
| 7 | 07 Ask Felipe.png | Ask Felipe answering "When is the next home game?" |
| 8 | 08 English or Spanish.png | Settings and Tell ASB anything |

The compositor is a scratch script; to redo a shot, capture with `xcrun simctl io <UDID> screenshot` and rebuild in the same style (paper `#FBF6EC`, Barlow Condensed 700 headline, Atkinson subline, ink frame with hard shadow).

Shots 1 to 3 matter most: they are the ones shown in search results. Optional: a 15 to 30 second app preview video at 886 x 1920 showing Home, Schedule and a reminder notification arriving.

---

## 13. Privacy page lines that must change for the iOS app (done 2026-12-11, website 59995a2 and 2d2b6bc)

Source: `Not on Drive/Website/fremontasb-site/src/pages/Privacy.jsx`. Make these before submitting, since App Review reads the policy.

1. Page subtitle.
   - Now: "What this website collects, and what it doesn't."
   - New: "What this website and the Firebird Hub app collect, and what they don't."

2. Browsing the site, first paragraph.
   - Now: "You can read everything on fremontasb.org without an account. We don't sell data or run ads. Your browser may save small settings on your own device (like the language you picked, or a copy of the latest news so pages load faster)."
   - New: "You can read everything on fremontasb.org and use the Firebird Hub app without an account. We don't sell data or run ads. Your browser, or the app on your phone, may save small settings on your own device, like the language you picked, the first name you typed into the app, or a copy of the latest news so pages load faster. These stay on your device, and deleting the app removes them."

3. Google Analytics paragraph, add a last sentence.
   - Now ends: "Google's advertising and ad personalization features are turned off."
   - New, added after it: "The Firebird Hub app for iPhone doesn't use Google Analytics or any other analytics or tracking."

4. Sign in with Google section, add a sentence after its first paragraph.
   - Now: "Some ASB forms, like Homecoming Court nominations, ask you to sign in with your school Google account so each student gets exactly one say."
   - New, added after the paragraph: "The Firebird Hub app for iPhone doesn't use Google sign-in. If you type your first name into the app, it stays on your phone and is never sent to us."

5. The contact form.
   - Now: "When you use the form on the Contact page, we save your name, the email you give us, and your message in a private ASB Google Sheet."
   - New: "When you use the form on the Contact page, or Tell ASB anything in the Firebird Hub app, we save your name, the email you give us, and your message in a private ASB Google Sheet."

6. Ask Felipe, second paragraph (only if Gemini stays on).
   - Now: "We never send your name, your email, or your Schoology calendar link."
   - New: "We never send your name, your email, the first name you typed into the app, or your Schoology calendar link. The app asks you before it sends your first question to Gemini."
   - If Felipe ships in data-only mode, replace the whole paragraph that starts "Other questions are sent to Google's Gemini AI service" with: "Other questions are sent to the app's server, which answers them from the same school data: events, games, clubs, announcements, spirit points and the bell schedule. We send your question, your last few messages in that chat, and the language you picked. No AI service from another company is used."

7. Ask Felipe, daily counts.
   - Now: "To keep Felipe working for everyone, the server also counts how many questions each browser and each network asks in a day."
   - New: "To keep Felipe working for everyone, the server also counts how many questions each copy of the app, each browser and each network asks in a day. The app makes a random code for this that says nothing about who you are."

8. Ask Felipe, last paragraph.
   - Now: "Google handles them under its Gemini API terms and may use them to improve its services."
   - New with a paid Gemini key: "Google handles them under its paid Gemini API terms, which don't allow Google to use them to improve its products." (A paid key still doesn't meet the Gemini terms' under-18 rule, so this line is only for a future where the district approves an AI setup.)
   - With data-only mode: delete the sentence.
   - (Keeping the unpaid tier is not an option for a student app; see section 0, item 2. If it ever stays, the line must also say Google's reviewers may read questions.)

9. New section after Ask Felipe: "Your Schoology calendar in the Firebird Hub app".
   - "If you choose to, you can paste your personal Schoology calendar link into the app to see your upcoming assignments. The app sends that link to its own server only to fetch your calendar, and the server doesn't save or log it. The link and your assignment list are kept only on your phone, and you can remove them any time with Disconnect."

10. New section: "Weather, reminders, slides and the Fit Check in the app".
   - "The weather line asks Open-Meteo for the weather at the school's location, not yours, and the app never asks for your location. Reminders and the morning schedule note are set on your phone, and we don't run a server that sends notifications. The club info slides are shown from Google Slides, so Google can see that the slides were opened. When Spirit Wear submissions are open, the Fit Check looks at your photo on your phone and doesn't upload it."

11. Questions section.
   - Now: "Email us at fremonthighschoolasb@gmail.com and we'll answer, or remove something you submitted."
   - New: "Email us at fremonthighschoolasb@gmail.com and we'll answer, or remove something you submitted, like a message you sent us. Everything else the app keeps is on your phone, and deleting the app removes it."

Keep the in-app notice in `index.html` (line 481, "Ask Felipe answers simple questions from the app's data on your device...") and its Spanish entry in app.js in step with items 6 to 8.

### Download the App page (marketing URL), also wrong for iOS
Source: `src/pages/DownloadApp.jsx`.
- Now (hero): "It will handle the parts of ASB that need a sign-in, like club forms, spirit points, and bell schedules."
  New: "Firebird Hub puts the bell schedule, events, sports, spirit points and clubs on your phone, with reminders for games and the end of class."
- Now: "The website is for reading information, and the app is for things you need to sign in for."
  New: "The website has everything about ASB, and the app keeps your school day in your pocket."
- Now (after release): "Sign in with Google after installing."
  New: "No sign-in needed. Open the app and it's ready."
- The APP list item "Club form submissions" ("Submit club forms in the app.") should become "Clubs" ("Search the club list and find a club that fits you.").
- The App Store button turns on by setting `links.appStore` in `src/data/sources.js`, only once the app is live and Abir says go.
