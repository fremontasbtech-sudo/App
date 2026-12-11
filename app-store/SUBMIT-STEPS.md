# Firebird Hub: steps to submit to the App Store

Written 2026-12-11 10:10 PT. The app, the website pages, the screenshots and every listing field are ready (App 1efb379, website 2d2b6bc). What is left needs an adult Apple account holder, because Apple only lets an adult with legal authority publish, sign and accept agreements. Each step says who does it. Paste-ready text for every field is in `LISTING.md` (section numbers below).

---

## Step 1. Decide who publishes (Abir and the ASB advisor)

Pick one. Option A is strongly better, because App Review rejects apps that use a school's name and logo when an unrelated person publishes them (guideline 5.2.1).

**A. The district publishes it (recommended).** Fremont Union High School District already has an Apple developer account: it publishes the "Lynbrook High School" app (seller id 1444934578). Ask the ASB advisor to send this to the district's technology office:

> Fremont High's ASB has built Firebird Hub, a free student app with the bell schedule, events, sports, spirit points and clubs. It's ready for App Store review and has no ads, accounts, tracking or AI. Could the district publish it under its existing Apple developer account (the one that publishes the Lynbrook High School app), as an Unlisted app, and add our advisor as an App Manager in App Store Connect? The privacy policy is at https://www.fremontasb.org/privacy. Everything else, including the build, is prepared.

Then the district's Account Holder adds the advisor as **App Manager** (App Store Connect > Users and Access). Apple's minimum age for App Store Connect users isn't clear, so plan on the advisor doing the uploads.

**B. An adult enrolls as an individual.** The advisor or a parent enrolls at https://developer.apple.com/programs/enroll/ (USD 99 a year; the account holder pays and accepts the agreement). They appear as the seller under their own legal name. They also need a signed letter from the principal, on school letterhead, saying Fremont High School allows Firebird Hub to use the Fremont name and Firebird logo. Attach it in App Review (Step 6).

## Step 2. Agreements (account holder)

In App Store Connect > Business, the account holder accepts the **Free Apps agreement** if it isn't already active. No banking or tax forms are needed for a free app.

## Step 3. Create the app record (App Manager or account holder)

App Store Connect > Apps > + > New App:

| Field | Value |
|---|---|
| Platform | iOS |
| Name | Firebird Hub: Fremont ASB (LISTING §1) |
| Primary language | English (U.S.) |
| Bundle ID | org.fremontasb.firebirdhub (register it first at developer.apple.com > Identifiers > + > App IDs if it isn't in the list; no capabilities needed) |
| SKU | firebirdhub-ios |
| User access | Full access |

## Step 4. Build and upload (on this Mac, by the App Manager or account holder)

1. Xcode > Settings > Accounts > + > Apple ID: sign in with the account that is on the team.
2. Find the 10-character **Team ID** at https://developer.apple.com/account (Membership details).
3. In Terminal, run:

```bash
cd "$HOME/Desktop/Claude/Courses/ASB/Not on Drive/App/ios-app" && ./release.sh TEAMID
```

Replace TEAMID with the real one. The script rebuilds the app from `FirebirdHub/`, archives it, signs it automatically and uploads it. The build appears in App Store Connect > TestFlight after 10 to 30 minutes. If Xcode asks to create a signing certificate, choose Allow. Claude can run this step once the account is signed in to Xcode.

Optional but worth it: install TestFlight on an iPhone and try the build once on cellular data (Securly blocks firebirdhub.vercel.app on school Wi-Fi and on this Mac).

## Step 5. Fill the listing (App Manager)

In the app's page, version 1.0:

| Where | What | LISTING section |
|---|---|---|
| App Information | Subtitle, Category Education, secondary Productivity, Content Rights: "No third-party content" | §2, §6 |
| App Information > Age Rating | Answer the questionnaire; result 4+ | §10 |
| App Privacy | Privacy Policy URL https://www.fremontasb.org/privacy, then the data types in the "Enter this for iOS v1" table | §9 |
| Pricing and Availability | Free, United States. Under App Distribution Methods choose **Unlisted** (or Public if the district prefers) | |
| 1.0 > Screenshots | iPhone 6.9-inch: upload the 8 PNGs in `app-store/screenshots/` in order 01 to 08 | §12 |
| 1.0 > Text | Promotional text, Description, Keywords, Support URL, Marketing URL | §3, §4, §5, §7 |
| 1.0 > Build | Pick the uploaded build. Export compliance: answered already (the app says it uses no non-exempt encryption) | |
| 1.0 > General | Copyright, for example "2026 Fremont Union High School District" | §8 |
| 1.0 > App Review Information | Sign-in required: **off**. Contact name and phone of the advisor or account holder, email fremonthighschoolasb@gmail.com. Notes: paste §11 and fill the contact line | §11 |
| Version Release | "Manually release this version", so it goes out only when ASB says go | |

Unlisted apps: Apple reviews the app first, then the account holder requests Unlisted distribution at https://developer.apple.com/contact/request/unlisted-app/ with the app's Apple ID. If that feels like extra steps, Public works too: the app is harmless to anyone who finds it.

## Step 6. Attachments and submit (App Manager)

- If Option B: attach the principal's permission letter under App Review Information > Attachment.
- Optional: a short screen recording of the Schoology connect flow, with the link blurred (the review notes mention it).
- Press **Add for Review**, then **Submit**. Review usually takes 1 to 3 days. Apple emails the account holder.

## Step 7. After approval (Abir's go)

- Release it (Version Release was manual).
- Tell Claude the App Store link. Claude sets `links.appStore` in the website's `src/data/sources.js`, so the Download App page shows the App Store button, pushes and checks it live. This is a launch to the whole school, so it waits for Abir's go.

---

## If App Review rejects it

Most likely reasons and answers are in `REVIEW-RISKS.md`. The usual one for an app like this is 4.2 (minimum functionality). The reply: the app works offline, schedules local reminders for games and events, has a daily 7:15 AM schedule notification, uses the native share sheet and haptics, and has no web-browser UI. Send Claude the rejection text and it will draft the reply or make the fix.

## Each later update

1. Make the change in `FirebirdHub/` as usual (the website copy updates on push).
2. Raise `MARKETING_VERSION` in Xcode (1.0 to 1.1) for a visible update.
3. Run `./release.sh TEAMID` again (the build number is the date and time, so it always goes up), then submit the new version.
