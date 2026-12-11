# Critic pass on the App Store files

Written 2026-12-11 09:42 PT. I read REVIEW-RISKS.md, LISTING.md and WEBVIEW-AUDIT.md as a skeptical App Review reviewer, checked their claims against the code (App commit ff8a2ca, website commit 127e63d, `ios-app/`), and fixed the files where the fix was clear. Copies of the three files as they were before this pass are in the session scratchpad only; the change list below is the record.

---

## 1. Blocking problem found in the code (not fixed here)

**`ios-app/native/native.js` line 89 is a syntax error.**

```js
if(SB){ quiet(SB.setStyle({ style: "DARK" }) // light text on the cardinal header); }
```

The `//` comment swallows `); }`. `node --check native/native.js` fails with "missing ) after argument list", and the built copy `ios-app/www/native.js` is identical. The whole bridge never runs, so `window.FH_NATIVE` is never set and `app.js` behaves like the website inside the app: Felipe and Schoology call relative `/api` URLs that fail, Google sign-in is offered and dead-ends, there are no Remind me buttons, no morning note setting, no haptics, and outside links open inside the web view. That is a certain 2.1 and 4.2 rejection. Fix: move the comment after the closing `}`, run `node --check`, run `npm run sync`, and add a `node --check` step to `build-www.mjs`. I left the code alone because this pass was limited to the three documents and other work on the app is in progress.

---

## 2. What I changed

### REVIEW-RISKS.md
- Added a "what the build actually has" paragraph: Remind me on Home cards and the Morning schedule note exist; class-ending alerts, Sports-tab reminders, any share button, an in-app Privacy link, a Felipe consent sheet, a Felipe mode without Gemini, bundled fonts and an app privacy manifest do not.
- Rank 3 now leads with "ship Felipe without Gemini". The Gemini API Additional Terms (read today at ai.google.dev/gemini-api/terms) forbid apps "likely to be accessed by individuals under the age of 18" on every tier. The old text said only "check the terms" and implied a paid key was the fix; a paid key only stops Google from training on prompts.
- Rank 4 (2.5.2) lowered from medium-high to low. The Fit Check never runs in v1 (`CONFIG.apiUrl` is empty), and the guideline itself has no WebKit exception; the license agreement is what allows interpreted code run by WebKit. This removed a direct contradiction with WEBVIEW-AUDIT S11.
- Rank 14 (5.2.2) raised to high for Gemini; added the Open-Meteo attribution requirement and the App Store Connect Content Rights answer.
- Added rank 18 (apps meant for one organization, request Unlisted) and rank 19 (the native.js crash), plus sections 18 and 19 (one-organization rejections; iPhone-only apps still run on iPad).
- Section 5: data list now matches the code (6 messages of 500 characters, `fh_felipe_cid`, per-IP counts, Google Fonts and the Slides embed); the App Privacy answers now point to LISTING.md section 9 as the single source; purpose strings and `ITSAppUsesNonExemptEncryption` marked as already in `Info.plist`; the app target has no `PrivacyInfo.xcprivacy` yet.
- Section 6: removed the unsourced "used by about 2,000 students"; native features now named as built (no "Schedule tab, bell icon"); review notes point to LISTING.md section 11.
- Section 8: name, subtitle and secondary category aligned with LISTING.md ("Firebird Hub: Fremont ASB", "Fremont High bells and events", Productivity). The old text said "Firebird Hub" and "Utilities or Lifestyle".
- Section 9: Contests changed from Infrequent to No and Medical from "maybe Infrequent" to None, to match LISTING.md section 10; expected rating 4+; the claim that Apple lets you pick a higher rating than the calculated one is marked unconfirmed.
- Section 10: CLIP download size changed from "tens of MB" to an estimated 90 to 150 MB, matching WEBVIEW-AUDIT.
- Section 13: notes the existing "Clear my info" button.
- Technical requirements: "Capacitor 7 needs iOS 14" replaced with the real setup (Capacitor 9, deployment target iOS 16.0); the iOS 13 upload rule marked unconfirmed.
- ACCOUNT: FUHSD is already enrolled (App Store lookup today: "Lynbrook High School", seller "Fremont Union High School District", developer id 1444934578, updated 2026-10-05). Removed "may already be enrolled, ask first". Unlisted no longer claimed to "lower 4.2 pressure".

### LISTING.md
- Section 0, item 1: the fallback said the advisor enrolls and gets an education fee waiver. Fee waivers are for organizations only; an individual pays USD 99 and appears as the seller under their own name. Also flagged that adding Abir (under 18) as an App Store Connect user is unconfirmed, which REVIEW-RISKS already warned about.
- Section 0, item 2: the under-18 rule applies to paid keys too; data-only mode doesn't exist yet and needs a request flag or separate endpoint, since switching Gemini off would also change the website.
- Build checks: split into Done and Still to do, from the code. Added the native.js fix, the missing in-app Privacy link, the Open-Meteo credit, the app privacy manifest and the unbuilt share button.
- Promotional text: the old text advertised finals week (Dec 15 to 18), which will be over before approval. New text (150 characters) points at the morning note and Remind me.
- Description: removed "turn on an alert a few minutes before class ends" and "Share any event or game ... from the share button" (neither exists); the reminder sentence now says Remind me is on the Home screen; added the morning note. Exact count 2,858.
- App Privacy table: added Google Fonts and the Slides embed rows; "Reminders and class alerts" renamed to what exists.
- Age rating table: added Shared Location and Dating and Relationships rows.
- Review notes: step 1 no longer sends the reviewer to a share button; step 2 no longer names a "Remind me before class ends" button; step 3 no longer names a bell icon in Sports; added the Morning schedule note, the name and Schoology dialog, the Unlisted request, a conditional Felipe sentence and the permission letter attachment. 3,084 characters (limit 4,000).
- Screenshots: removed the class-ending toggle and the Sports reminder bell; shot 1 shows "Reminder set", shot 8 shows the morning note.
- Privacy page draft: reminders wording fixed, Slides embed mentioned, and a note that a paid Gemini key still doesn't meet the under-18 rule.

### WEBVIEW-AUDIT.md
- Added a status table: M1 to M8, S1, S3, S4, S5 and S10 are done in ff8a2ca; S2, S6, S7, S8, S9, S11 and N5 are open; S11b is partial. The flag is `NATIVE`, not `IS_NATIVE`, and line numbers are now off.
- Added M9, the native.js syntax error.
- Android origin corrected from `http://localhost` to `https://localhost` (the Capacitor default since version 6).
- S11: same 2.5.2 correction as above, and the model sizes marked as estimates.

### Character counts and dashes
Checked with a script after the edits: name 25 of 30, subtitle 29 of 30, promotional text 150 of 170, description 2,858 of 4,000, keywords 100 of 100, review notes 3,084 of 4,000. No em or en dashes in any of the four files.

---

## 3. Still uncertain (not fixed)

1. **Live Felipe CORS.** This Mac's network filter answers requests to firebirdhub.vercel.app with "400 missing required Host header", so the `/api/ask` and `/api/schoology` preflights from `capacitor://localhost` could not be checked live. Check from a phone hotspot or another network.
2. **Review over winter break.** If App Review runs Dec 21 to Jan 1, the Home list may show only the break, and no-school items have no Remind me button, so the reviewer may not find the main native feature. Consider making the Remind me button reachable on Sports cards too, or attach a screen recording of a reminder firing.
3. **Is the native layer enough for 4.2?** Remind me plus a morning note is thin. Class-ending alerts, a share button and a Home Screen widget would make the case much stronger. This is a judgement call, not a rule.
4. **Age rating details.** The November 2026 descriptors (Shared Location; Dating and Relationships), the 2027-01-12 deadline and whether a higher manual rating can be picked come from REVIEW-RISKS.md's sources, which I could not open today (web research credits ran out). The Contests answer (No) depends on Apple's definition in the live form.
5. **Gemini alternatives.** Whether Google Cloud Vertex AI, a Workspace for Education setup or another provider allows use by under-18 students was not checked. Any of them needs a district decision and a new privacy label.
6. **Open-Meteo terms.** The non-commercial limit and the CC BY 4.0 attribution are from memory of its terms page, not reread today.
7. **Minors in App Store Connect.** Whether a 17-year-old can be added as a Developer or App Manager user is still unconfirmed.
8. **The "one organization" rejection.** Apple sometimes rejects apps meant for a single organization; the exact guideline number cited in those rejections (3.2) was not rechecked. Requesting Unlisted distribution covers it either way.
9. **Data-only Felipe and the label.** Even with no Gemini, questions still reach `/api/ask` and general answers are cached for 6 hours under a hash. Listing Other User Content as collected is the cautious choice; Apple might count it as real-time only. Vercel's own request logs (IP addresses) were not counted in the label.
10. **Iffy description lines.** "An ASB officer will reply to the email you give" is a promise ASB has to keep. "Felipe only answers school topics" in the review notes should be tested against the live prompt before submitting, since a reviewer will probe it.
11. **Dormant code.** Fire Bucks code and the hidden Spirit Wear form still ship inside `app.js`; `vision.js` is still copied into `www/`. Low risk, but a strict reviewer could cite 2.3.1.
