
document.documentElement.classList.add('js');

/* =====================================================
   CONFIG — ASB Tech edits live here
===================================================== */
const CONFIG = {
  // Paste the Apps Script web-app /exec URL (see App/backend/README.md).
  // While empty, nothing can be saved, so the Spirit Wear form stays hidden (Spirit shows
  // "submissions open during spirit weeks" instead). Setting it brings the form back.
  apiUrl: "",
  // Paste the school Google OAuth client ID to enable real sign-in.
  googleClientId: "276898272987-3ochuui26f5377e3mmmjcg39quki6ukk.apps.googleusercontent.com"
};

/* Spirit Wear dress-up days. The submit form (with the Fit Check) shows only while
   CONFIG.apiUrl is set AND one of these days is today or up to 2 days ago; otherwise Spirit
   shows the "submissions open during spirit weeks" card. Add each spirit week's days here.
   id must match a theme in vision.js (island, nerd, camo, jersey, colors) or the Fit Check
   falls back to its color check. Example: the Survivor BTS week, Aug 24 to 28, 2026.
   Felipe (api/ask.js STATIC_FACTS, the SPIRIT line) only says submissions open during spirit
   weeks and points students to the Spirit tab. If you change how Spirit Wear works, update
   that line too, so Felipe and the Spirit tab never disagree. */
const SPIRIT_DAYS = [
  { date:"2026-08-24", id:"island", en:"Mon · Island (beach)",       es:"Lun · Isla (playa)" },
  { date:"2026-08-25", id:"nerd",   en:"Tue · Outwit (nerd)",        es:"Mar · Outwit (nerd)" },
  { date:"2026-08-26", id:"camo",   en:"Wed · Outlast (camo)",       es:"Mié · Outlast (camuflaje)" },
  { date:"2026-08-27", id:"jersey", en:"Thu · Outplay (jersey)",     es:"Jue · Outplay (jersey)" },
  { date:"2026-08-28", id:"colors", en:"Fri · Tribe (class colors)", es:"Vie · Tribu (colores de clase)" }
];

// Feature flags — flip to true to bring a feature back into the live app.
// Fire Bucks (Firebird Card, QR, teacher "give" screen) stays built in the repo,
// but is hidden from the live app for now. Set fireBucks:true to re-enable it.
const FEATURES = { fireBucks: false };

/* iOS app (Capacitor). native.js sets window.FH_NATIVE before this file runs. The files are
   served from capacitor://localhost there, so the app's own /api calls need the full address,
   and Google sign-in (which does not run inside an app's web view) is replaced by a first name
   kept on the phone. On the web NATIVE is false and nothing below changes. */
const NATIVE = !!window.FH_NATIVE;
const API_BASE = NATIVE ? "https://firebirdhub.vercel.app" : "";
const NATIVE_ID = "on-device"; // stands in for a Google email in the iOS app
// Back from "Sign in with Schoology": /api/schoology-auth returns to #sgyauth=<sealed token> or
// #sgyautherr=<why>. Take it out of the address bar before anything reads or shares the URL.
const SGY_RETURN = (function(){
  const m = location.hash.match(/^#sgyauth(err)?=([\w-]{1,2048})$/);
  if(!m) return null;
  try{ history.replaceState(null, "", location.pathname + location.search + "#schedule"); }catch(e){ location.hash = "schedule"; }
  if(m[1]) return { error: m[2] };
  // Only finish a sign-in that was started in this browser (see "oauth" below), not one from a link.
  let began = 0; try{ began = +localStorage.getItem("fh_sgy_began") || 0; localStorage.removeItem("fh_sgy_began"); }catch(e){}
  return Date.now() - began < 20*60*1000 ? { token: m[2] } : { error: "expired" };
})();
const SHARE_ICO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let shareItems = {};
const REMIND_KEY = "fh_reminders_v1";   // { id: { at, title } }
const MORNING_KEY = "fh_morning_note_v1"; // "1" when the morning note is on
const MORNING_BASE = 2000000000;          // notification ids for morning notes: base + day number
const BELL_ICO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 20.5a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/* The Events spreadsheet (Spirit Points, Events and Sports tabs) is PRIVATE, so the app
   reads those tabs through the website's proxy, which fetches them via the owner's Apps
   Script and CDN-caches the CSV with CORS *. Never add a cache-buster to these URLs:
   every new query string is a slow CDN miss that waits on Apps Script.
   Spirit Points is a matrix: col A = class, each next column = an event; a class's
   total is the sum of its row. Add an event = add a column, nothing else. */
const SHEET_PROXY = "https://www.fremontasb.org/api/sheet?tab=";
const SPIRIT_SHEET = SHEET_PROXY + "Spirit%20Points";

// Fetch a sheet CSV with a timeout. A 200 that's empty or an HTML page (a school filter,
// a captive portal) counts as a failure, so it can never replace good data.
async function fetchCsv(url, ms){
  const ctrl = typeof AbortController!=="undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, ms||10000) : null;
  try{
    const res = await fetch(url, ctrl ? { signal:ctrl.signal } : undefined);
    if(!res.ok) throw new Error("HTTP "+res.status);
    const text = await res.text();
    if(!text.trim() || /^\s*</.test(text)) throw new Error("not a CSV");
    if((text.match(/"/g)||[]).length % 2) throw new Error("cut off"); // a reply that stopped inside a cell
    return text;
  } finally { if(timer) clearTimeout(timer); }
}
// A reply with under half the rows of the last good copy is probably cut off, so it has to come
// twice in a row before it replaces what is on screen.
const shrunkOnce = {};
function looksCutOff(name, n, prev){
  if(prev < 8 || n*2 >= prev){ shrunkOnce[name] = 0; return false; }
  shrunkOnce[name] = (shrunkOnce[name]||0) + 1;
  return shrunkOnce[name] < 2;
}
// Same "is this cell flagged?" rule as the website (api/_events.js isYes).
function sheetYes(v){ const t=String(v||"").trim().toLowerCase(); return t!=="" && (t==="y"||t==="yes"||t==="true"||t==="x"||t==="✓"||t==="1"||t==="done"||t.charAt(0)==="y"); }
// Dates typed into the sheet, same formats as the website's normDate (api/_events.js):
// ISO (2026-10-28) or M/D/YYYY and M/D/YY (10/28/2026, 10/28/26). Returns "" otherwise.
function normSheetDate(s){
  s = String(s||"").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), y, mo, d;
  if(m){ y=+m[1]; mo=+m[2]; d=+m[3]; }
  else if((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))){ y=+m[3]; if(y<100) y+=2000; mo=+m[1]; d=+m[2]; }
  else return "";
  if(mo<1 || mo>12 || d<1 || d>new Date(y, mo, 0).getDate()) return "";
  return y+"-"+("0"+mo).slice(-2)+"-"+("0"+d).slice(-2);
}
// English or Spanish for text the app builds itself (More → Settings → Language).
// Static markup goes through I18N_EN_ES instead.
function tr(en, es){ return (typeof fhLang!=="undefined" && fhLang==="es") ? es : en; }
// Write text only when it changed, so live regions don't re-announce every tick.
function setText(el, txt){ if(el && el.textContent!==txt) el.textContent = txt; }

/* ---- backend calls (Apps Script). Both return null in demo mode. ---- */
async function apiPost(body){
  if(!CONFIG.apiUrl) return null;
  const r = await fetch(CONFIG.apiUrl, { method:"POST",
    headers:{ "Content-Type":"text/plain;charset=utf-8" },  // simple request: no CORS preflight
    body: JSON.stringify(body) });
  return r.json();
}
async function apiGet(params){
  if(!CONFIG.apiUrl) return null;
  const u = new URL(CONFIG.apiUrl);
  Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));
  const r = await fetch(u);
  return r.json();
}

/* Official 2026-27 FHS weekly bell schedule (2627FHSBellSchedule.pdf / fhs.fuhsd.org). */
const SCHEDULES = {
  mon: { label: "Monday", rows: [
    ["Period 1","8:30","9:15"],["Period 2","9:20","10:05"],["Tutorial","10:10","10:35"],
    ["Period 3","10:40","11:25"],["Brunch","11:25","11:40"],["Period 4","11:50","12:35"],
    ["Period 5","12:40","1:25"],["Lunch","1:25","2:05"],["Period 6","2:15","3:00"],["Period 7","3:05","3:50"]
  ]},
  a: { label: "A day \u00b7 Tue & Thu", rows: [
    ["Period 1","8:30","10:00"],["Period 2","10:05","11:35"],["Brunch","11:35","11:50"],
    ["Period 3","12:00","1:30"],["Lunch","1:30","2:10"],["Period 7","2:20","3:50"]
  ]},
  b: { label: "B day \u00b7 Wed & Fri", rows: [
    ["Collaboration (staff only)","7:35","8:25"],["Period 4","8:30","10:05"],["Tutorial","10:10","10:50"],
    ["Brunch","10:50","11:05"],["Period 5","11:15","12:45"],["Lunch","12:45","1:25"],["Period 6","1:35","3:05"]
  ]}
};
/* 1st semester finals days (official PDF "2026-2027 1st Semester Finals Schedule", fhs.fuhsd.org >
   Bell Schedules). SPECIAL_DAYS below says which date runs which of these. */
function finalsFull(a,b){ return [[a+" Final","8:30","10:30"],["Brunch","10:30","10:50"],[b+" Final","11:00","1:00"],["Lunch","1:00","1:40"],["Enrichment","1:50","3:50"]]; }
function finalsMin(n){ return [["Enrichment","8:30","9:30"],["Brunch","9:30","9:40"],[n+" Final","9:50","11:50"],["Lunch","12:00","12:30"]]; }
SCHEDULES.fin13 = { label:"Finals: 1st & 3rd", rows:finalsFull("1st","3rd") };
SCHEDULES.fin56 = { label:"Finals: 5th & 6th", rows:finalsFull("5th","6th") };
SCHEDULES.fin47 = { label:"Finals: 4th & 7th", rows:finalsFull("4th","7th") };
SCHEDULES.fin2  = { label:"Finals: 2nd (min day)", rows:finalsMin("2nd") };
const SCHED_LABEL_ES = { mon:"Lunes", a:"D\u00eda A \u00b7 mar y jue", b:"D\u00eda B \u00b7 mi\u00e9 y vie", fin13:"Finales: 1.\u00ba y 3.\u00ba", fin56:"Finales: 5.\u00ba y 6.\u00ba", fin47:"Finales: 4.\u00ba y 7.\u00ba", fin2:"Finales: 2.\u00ba (d\u00eda corto)" };

/* FUHSD 2026-27 calendar (fuhsd.org > About Us > Calendar): days with no classes, as
   [from, to, reason, Spanish]. Classes run 2026-08-17 to 2027-06-03.
   Update this every August with the new district calendar. */
const SCHOOL_YEAR = { first:"2026-08-17", last:"2027-06-03" };
const NO_CLASSES = [
  ["2026-09-07","2026-09-07","Labor Day","D\u00eda del Trabajo"],
  ["2026-10-12","2026-10-12","Teacher Non-Duty Day","D\u00eda sin clases"],
  ["2026-11-11","2026-11-11","Veterans Day","D\u00eda de los Veteranos"],
  ["2026-11-25","2026-11-27","Thanksgiving Break","Vacaciones de Acci\u00f3n de Gracias"],
  ["2026-12-21","2027-01-01","Mid-Year Break","Vacaciones de mitad de a\u00f1o"],
  ["2027-01-18","2027-01-18","Martin Luther King Jr. Day","D\u00eda de Martin Luther King Jr."],
  ["2027-02-15","2027-02-19","Presidents' Week","Semana de los Presidentes"],
  ["2027-03-15","2027-03-15","Non-Duty Day","D\u00eda sin clases"],
  ["2027-04-12","2027-04-16","Spring Break","Vacaciones de primavera"],
  ["2027-05-31","2027-05-31","Memorial Day","D\u00eda de los Ca\u00eddos"]
];
/* Dated days that don't run their weekday's schedule ("YYYY-MM-DD": a key of SCHEDULES): A/B swaps
   for weeks where a mid-week day off shifts the pattern, and finals days.
   Monday-off weeks need nothing here: Tue A, Wed B, Thu A, Fri B is already the default.
   Source: "FHS Bell Schedules - Full Export.md" (Thanksgiving Week 2025 ran Mon A, Tue B,
   Wed-Fri off, and its pattern rule: the remaining days alternate A, B starting Monday).
   Keep these in step with SPECIAL_DAYS in api/ask.js and the Special weeks below. */
const SPECIAL_DAYS = {
  "2026-11-09":"a", "2026-11-10":"b",   // Veterans Day week, Wed 11-11 off
  "2026-11-23":"a", "2026-11-24":"b",   // Thanksgiving week, Wed 11-25 to Fri 11-27 off
  "2026-12-15":"fin13", "2026-12-16":"fin56", "2026-12-17":"fin47", "2026-12-18":"fin2" // 1st semester finals (Mon 12-14 is a regular Monday)
};
function noClassReason(iso){
  // Summer is June 1 to the first day, and the last day to Aug 10. Past that, the table is
  // out of date (a new school year), so the app falls back to the regular week instead of
  // calling every day a day off.
  const SUMMER = ["Summer Break","Vacaciones de verano"];
  if(iso < SCHOOL_YEAR.first) return iso >= SCHOOL_YEAR.first.slice(0,4)+"-06-01" ? SUMMER : null;
  if(iso > SCHOOL_YEAR.last) return iso <= SCHOOL_YEAR.last.slice(0,4)+"-08-10" ? SUMMER : null;
  for(let i=0;i<NO_CLASSES.length;i++){ const r=NO_CLASSES[i]; if(iso>=r[0] && iso<=r[1]) return [r[2], r[3]]; }
  return null;
}
function isoWeekday(iso){ const m=String(iso).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? new Date(+m[1],+m[2]-1,+m[3]).getDay() : -1; }
function isClassDay(iso){ const wd=isoWeekday(iso); return wd>=1 && wd<=5 && !noClassReason(iso); }
function nextClassDay(iso){ for(let i=1;i<=60;i++){ const d=isoAddDays(iso,i); if(d > SCHOOL_YEAR.last) return ""; if(isClassDay(d)) return d; } return ""; }
// "Tuesday, Oct 13" (or "martes 13 de oct." in Spanish)
function longDayLabel(iso){
  const m=String(iso).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(!m) return iso;
  const wd=isoWeekday(iso);
  return tr(["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][wd]+", "+["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+m[2]-1]+" "+(+m[3]),
    ["domingo","lunes","martes","mi\u00e9rcoles","jueves","viernes","s\u00e1bado"][wd]+" "+(+m[3])+" de "+["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"][+m[2]-1]+".");
}
// Period names in the current language ("Period 3" -> "Periodo 3").
const PERIOD_ES = { "Brunch":"Brunch", "Lunch":"Almuerzo", "Tutorial":"Tutor\u00eda", "Rally":"Rally", "Enrichment":"Enriquecimiento",
  "Collaboration (staff only)":"Colaboraci\u00f3n (solo personal)", "CAASPP Testing (11th)":"Examen CAASPP (11.\u00ba grado)" };
function periodName(n){
  if(typeof fhLang==="undefined" || fhLang!=="es") return n;
  if(PERIOD_ES[n]) return PERIOD_ES[n];
  let m = n.match(/^Period (\d+)$/); if(m) return "Periodo "+m[1];
  m = n.match(/^Career Session #(\d+)$/); if(m) return "Sesi\u00f3n de carreras #"+m[1];
  m = n.match(/^(\d+)(st|nd|rd|th) Final$/); if(m) return "Final del periodo "+m[1];
  return n;
}

/* Regular-day templates reused across the built-in special weeks. */
const RALLY_B = SCHEDULES.b.rows.map(r => r[0]==="Tutorial" ? ["Rally","10:10","10:50"] : r);
const CAREER_MON=[["Period 1","8:30","9:10"],["Period 2","9:15","9:55"],["Career Session #1","10:05","10:30"],["Career Session #2","10:35","11:00"],["Brunch","11:00","11:15"],["Period 3","11:25","12:05"],["Period 4","12:10","12:50"],["Period 5","12:55","1:35"],["Lunch","1:35","2:15"],["Period 6","2:25","3:05"],["Period 7","3:10","3:50"]];
const CAASPP_TUE=[["CAASPP Testing (11th)","8:30","11:45"],["Brunch","11:45","12:00"],["Period 1","12:10","12:50"],["Period 2","12:55","1:35"],["Lunch","1:35","2:15"],["Period 3","2:25","3:05"],["Period 7","3:10","3:50"]];
const CAASPP_WED=[["Collaboration (staff only)","7:35","8:25"],["CAASPP Testing (11th)","8:30","11:10"],["Brunch","11:10","11:25"],["Period 4","11:35","12:20"],["Tutorial","12:25","12:50"],["Period 5","12:55","1:40"],["Lunch","1:40","2:20"],["Period 6","2:30","3:20"]];
const CAASPP_THU=[["CAASPP Testing (11th)","8:30","10:15"],["Brunch","10:15","10:30"],["Period 1","10:40","11:40"],["Period 2","11:45","12:45"],["Lunch","12:45","1:25"],["Period 3","1:35","2:35"],["Period 7","2:40","3:40"]];

/* Built-in special weeks (FHS "Special Bell Schedules"). Day PATTERNS repeat
   yearly; the "dates" text is a rough guide \u2014 follow announcements for the exact week. */
function D(d,label,rows){ return { d:d, label:label, rows:rows }; }
function OFF(d,reason){ return { d:d, label:"No School", rows:null, off:reason }; }
const A = SCHEDULES.a.rows, B = SCHEDULES.b.rows, MON = SCHEDULES.mon.rows;
const SPECIAL_WEEKS = [
  { id:"rally", name:"Rally Week", dates:"Rally week template",
    note:"A regular week, but Friday's Tutorial becomes the Rally (10:10\u201310:50).",
    days:[ D("Mon","Monday",MON), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day + Rally",RALLY_B) ] },
  { id:"labor", name:"Labor Day Week", dates:"early September",
    days:[ OFF("Mon","Labor Day"), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day",B) ] },
  { id:"homecoming", name:"Homecoming Week", dates:"Oct 5–9, 2026",
    note:"Friday runs a B day with the Homecoming Rally replacing Tutorial.",
    days:[ D("Mon","Monday",MON), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day + Homecoming Rally",RALLY_B) ] },
  { id:"nonduty", name:"Non-Duty Day Week", dates:"Oct 12–16, 2026",
    days:[ OFF("Mon","Teacher Non-Duty Day"), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day",B) ] },
  { id:"veterans", name:"Veterans Day Week", dates:"Nov 9–13, 2026",
    note:"Veterans Day is on Wednesday this year, so Monday is an A day and Tuesday is a B day.",
    days:[ D("Mon","A day",A), D("Tue","B day",B), OFF("Wed","Veterans Day"), D("Thu","A day",A), D("Fri","B day",B) ] },
  { id:"thanksgiving", name:"Thanksgiving Week", dates:"Nov 23–27, 2026",
    note:"Monday is an A day and Tuesday is a B day. There is no school Wednesday through Friday for Thanksgiving Break.",
    days:[ D("Mon","A day",A), D("Tue","B day",B), OFF("Wed","Thanksgiving Break"), OFF("Thu","Thanksgiving"), OFF("Fri","Thanksgiving Break") ] },
  { id:"finals1", name:"1st Semester Finals", dates:"Dec 14–18, 2026",
    days:[ D("Mon","Blocks 1\u20137",MON), D("Tue","Finals: 1st & 3rd",finalsFull("1st","3rd")), D("Wed","Finals: 5th & 6th",finalsFull("5th","6th")), D("Thu","Finals: 4th & 7th",finalsFull("4th","7th")), D("Fri","Finals: 2nd (min day)",finalsMin("2nd")) ] },
  { id:"mlk", name:"MLK Week", dates:"mid-January",
    days:[ OFF("Mon","MLK Jr. Day"), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day",B) ] },
  { id:"career", name:"Career Day Week", dates:"early February",
    note:"Monday is a custom all-blocks Career Day; Tue\u2013Fri are normal A/B.",
    days:[ D("Mon","Career Day",CAREER_MON), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day",B) ] },
  { id:"caaspp", name:"CAASPP Testing Week", dates:"early March \u00b7 11th graders test",
    note:"11th graders test Tue\u2013Thu; other grades have a delayed start, so check announcements.",
    days:[ D("Mon","Blocks 1\u20137",MON), D("Tue","CAASPP",CAASPP_TUE), D("Wed","CAASPP",CAASPP_WED), D("Thu","CAASPP",CAASPP_THU), D("Fri","B day",B) ] },
  { id:"march", name:"March Non-Duty Day Week", dates:"Mar 15–19, 2027",
    days:[ OFF("Mon","Non-Duty Day"), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day",B) ] },
  { id:"srfinals", name:"Senior Finals Week", dates:"late May",
    note:"Senior finals happen in class. Friday closes with the Senior Goodbye Rally.",
    days:[ OFF("Mon","Memorial Day"), D("Tue","A day",A), D("Wed","B day",B), D("Thu","A day",A), D("Fri","B day + Senior Goodbye Rally",RALLY_B) ] },
  { id:"finals2", name:"2nd Semester Finals", dates:"early June \u00b7 9th\u201311th",
    days:[ D("Mon","Finals: 4th & 7th",finalsFull("4th","7th")), D("Tue","Finals: 1st & 2nd",finalsFull("1st","2nd")), D("Wed","Finals: 5th & 6th",finalsFull("5th","6th")), D("Thu","Finals: 3rd (last day)",finalsMin("3rd")), OFF("Fri","Teacher Work Day") ] }
];

/* Upcoming events for the countdown (local time). */
let eventsCurated = false, eventsApiLoaded = false;
let EVENTS = [
  { name:"BTS Spirit Week", when:new Date(2026,7,24,8,30), end:new Date(2026,7,28,23,59), time:"All week", loc:"Campus", desc:"Survivor-themed spirit week: Mon Island, Tue Outwit, Wed Outlast, Thu Outplay, Fri Tribe.", tags:["Spirit","Dress up"] },
  { name:"BTS Rally", when:new Date(2026,7,28,8,30), end:new Date(2026,7,28,23,59), time:"During school", loc:"Gym", desc:"First rally of the year - wear your class colors and sit with your class.", tags:["Rally","Spirit"] },
  { name:"Beach Bash: Back-to-School Social", when:new Date(2026,7,28,18,15), end:new Date(2026,7,28,23,59), time:"6:15-8:15 PM", loc:"Cafeteria + outside", desc:"Kona Ice, photobooth, dance floor, spikeball, cornhole, and decorating.", tags:["Social","Free"] },
  { name:"Clubs Day", when:new Date(2026,8,16,12,0), end:new Date(2026,8,16,23,59), time:"Lunch", loc:"The quad", desc:"Fall club fair. Meet the clubs and sign up in person.", tags:["Clubs"] },
  { name:"Homecoming Court Nominations Open", when:new Date(2026,8,25,8,0), end:new Date(2026,8,25,23,59), time:"All day", loc:"fremontasb.org/homecoming-court", desc:"Nominate up to 4 seniors for Homecoming Court on the ASB website using your school Google account.", tags:["Homecoming","Court"] },
  { name:"Homecoming Week", when:new Date(2026,9,5,8,0), end:new Date(2026,9,9,23,59), time:"All week", loc:"Campus", desc:"Hallway decorations, spirit days, the royalty vote, and the Friday rally and dance.", tags:["Homecoming","Dance","Spirit"] },
  { name:"Multicultural Fair", when:new Date(2026,9,28,12,45), end:new Date(2026,9,28,23,59), time:"Lunch", loc:"Between the A and B buildings", desc:"Share your culture and recruit for your club. Sign-ups close Oct 25.", tags:["Clubs","Culture"] },
  { name:"Club Trivia Night", when:new Date(2027,0,27,18,0), end:new Date(2027,0,27,23,59), time:"Evening", loc:"TBA", desc:"Team trivia hosted by the Clubs Commission.", tags:["Clubs"] },
  { name:"Club Grub Day", when:new Date(2027,3,21,12,0), end:new Date(2027,3,21,23,59), time:"Lunch", loc:"The quad", desc:"Clubs sell food on campus - come hungry and support your favorite clubs.", tags:["Clubs","Food"] }
];

// Clubs + morning announcements come from the ASB website's Gemini-cleaned API
// (fremontasb.org). Raw gviz is the fallback if the API is unreachable.
const CLUBS_API = "https://www.fremontasb.org/api/clubs";
const ANN_API = "https://www.fremontasb.org/api/announcements";
const CLUB_SHEET = "https://docs.google.com/spreadsheets/d/1IQo9QG0ubONWAeaZfwPQ2GJH7zpBr_QexsH9o0XTOLg/gviz/tq?tqx=out:csv&gid=0";
// No built-in sample clubs: the list is the live API, the clubs sheet, or the last good
// copy saved on this device (CLUBS_CACHE_KEY). With none of those, Clubs shows a calm note.
let CLUBS = [];

/* =====================================================
   Tab navigation (hash deep-links, focus management)
===================================================== */
const VIEWS = ["home","schedule","spirit","clubs","sports","more","give"]; // "give" is reached by QR scan, not the nav
// A stray % in a shared link must never stop the app from starting.
function safeDecode(v){ try{ return decodeURIComponent(v); }catch(e){ return v; } }
function parseHash(){
  const h = location.hash.replace(/^#/,"");
  let [view, qs] = h.split("?");
  if(!VIEWS.includes(view)){ const v = view.replace(/\/+$/,"").toLowerCase(); if(VIEWS.includes(v)) view = v; } // "#Clubs", "#clubs/"
  const params = {};
  if(qs) qs.split("&").forEach(kv=>{
    const i = kv.indexOf("=");
    if(i>0) params[kv.slice(0,i)] = safeDecode(kv.slice(i+1).replace(/\+/g," "));
  });
  if(view==="give" && !FEATURES.fireBucks) return { view:"home", params:{} };
  return { view, params };
}
// push=true (a tap on a tab or a link to one) adds a history entry, so Back returns to the last
// tab instead of leaving the app.
function show(view, focusHeading, push){
  if(!VIEWS.includes(view)) view = "home";
  VIEWS.forEach(v=>{
    document.getElementById("view-"+v).classList.toggle("active", v===view);
  });
  document.querySelectorAll("[data-nav]").forEach(el=>{
    if(!el.closest("nav")) return;
    if(el.getAttribute("data-nav")===view) el.setAttribute("aria-current","page");
    else el.removeAttribute("aria-current");
  });
  // keep the QR's ?sid=… params in the URL while on the give screen
  if(history.replaceState && view!=="give"){
    if(push && location.hash!=="#"+view) history.pushState(null,"","#"+view);
    else history.replaceState(null,"","#"+view);
  }
  window.scrollTo({top:0, behavior:"auto"});
  if(focusHeading){
    const region = document.getElementById("view-"+view);
    region.setAttribute("tabindex","-1");
    region.focus({preventScroll:true});
  }
  if(view==="home") staggerOnce("eventList");
  if(view==="sports") loadSports();
  if(view==="spirit") renderSpiritWear();
  if(view==="clubs") staggerOnce("clubGrid");
}
document.addEventListener("click", e=>{
  const t = e.target.closest("[data-nav]");
  if(!t) return;
  if(t.tagName==="A" && (e.metaKey || e.ctrlKey || e.shiftKey)) return; // a new tab or window, as usual
  e.preventDefault();
  show(t.getAttribute("data-nav"), true, true);
});
// Closes whatever is open on top of the page (a dialog or Felipe). True if something was open.
function closeOverlays(){
  let any = false;
  document.querySelectorAll("dialog[open]").forEach(function(d){ d.close(); any = true; });
  if(window.closeFelipe && window.closeFelipe()) any = true;
  return any;
}
// Redraw part of the page without losing keyboard focus: the same control gets it back.
function keepFocus(box, redraw){
  const a = document.activeElement, had = box && a && a!==document.body && box.contains(a);
  const sel = !had ? "" : a.id ? "#"+CSS.escape(a.id) : ["data-sportpick","data-cat","data-sgyf","data-sgy","data-nav"].map(function(k){ return a.hasAttribute(k) ? "["+k+'="'+CSS.escape(a.getAttribute(k))+'"]' : ""; }).filter(Boolean)[0] || a.tagName.toLowerCase();
  redraw();
  if(!had || box.contains(document.activeElement)) return;
  const el = box.querySelector(sel) || box.querySelector("button, a[href]");
  if(el) el.focus({ preventScroll:true });
}
// Skip link: focus the open view's content in place. "#main" is not a view, so following the
// link as a hash would send the visitor to Home (and rewrite the URL).
function focusActiveView(){
  const region = document.querySelector(".view.active") || document.getElementById("main");
  if(!region) return;
  region.setAttribute("tabindex","-1");
  region.focus({preventScroll:true});
  window.scrollTo({top:0, behavior:"auto"}); // each view starts right under the sticky header
}
document.addEventListener("click", e=>{
  const a = e.target.closest && e.target.closest("a.skip");
  if(!a) return;
  e.preventDefault();
  focusActiveView();
});
window.addEventListener("hashchange", ()=>{
  const ph = parseHash();
  // Back with a dialog or Felipe open closes that and stays on the same tab.
  if(closeOverlays()){
    const on = document.querySelector(".view.active");
    if(on && history.pushState && location.hash!=="#"+on.id.replace(/^view-/,"")) history.pushState(null, "", "#"+on.id.replace(/^view-/,""));
    return;
  }
  // A hash that isn't a view (an in-page anchor such as #main) leaves the route alone.
  if(ph.view && !VIEWS.includes(ph.view)){
    const cur = document.querySelector(".view.active");
    if(cur && history.replaceState) history.replaceState(null, "", "#"+cur.id.replace(/^view-/,""));
    focusActiveView();
    return;
  }
  Object.keys(DROPDOWNS).forEach(id=>ddClose(DROPDOWNS[id], false)); // e.g. Back while a list is open
  if(ph.view==="give") fillGive(ph.params);
  show(ph.view, true);
});

const staggered = new Set();
function staggerOnce(id){
  const el = document.getElementById(id);
  if(!el || staggered.has(id)) return;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){ staggered.add(id); return; }
  staggered.add(id);
  [...el.children].forEach((c,i)=> c.style.animationDelay = (i*60)+"ms");
  el.classList.add("ready");
}

/* =====================================================
   Countdown to the next event
===================================================== */
const SENIOR_DAYS = 14; // senior nights join Upcoming once they are this close (site: useEvents.js)
function nowPST(){ return new Date(new Date().toLocaleString("en-US",{timeZone:"America/Los_Angeles"})); }
function tickCountdown(){
  const now = nowPST();
  const future = EVENTS.filter(function(e){ return e.when > now; });
  // A multi-day event with a clock time (the fall play, 7 PM for 3 nights) counts again each day.
  EVENTS.forEach(function(e){
    if(e.when > now || !(e.end > now) || withStartTime(e.when, e.time)===e.when) return;
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), e.when.getHours(), e.when.getMinutes());
    if(at <= now) at.setDate(at.getDate()+1);
    if(at <= e.end) future.push({ name:e.name, when:at });
  });
  // Every sports item the Home list shows (senior nights, pinned games, the Bell Game and the
  // fallback home games, kept by renderEvents) counts too, at its real start time, so "Next up"
  // names the same thing as the first card on Home.
  (homeSportsItems||[]).forEach(function(it){ const at = it.at || it.when; if(at > now) future.push({ name:it.name, when:at }); });
  // Days with no classes on the Home list count too, so Next up names the same thing as its first card.
  homeOffDays.forEach(function(it){ if(it.when > now) future.push({ name:it.name, when:it.when }); });
  const next = future.length ? future.reduce(function(a,b){ return a.when<b.when?a:b; }) : null;
  const nameEl = document.getElementById("nextupName");
  const timeEl = document.getElementById("nextupTime");
  // Only the event name is a live region, and it's rewritten only when it changes; the
  // ticking time isn't announced.
  if(!next){ setText(nameEl, tr("More events coming soon","Más eventos muy pronto")); setText(timeEl, ""); return; }
  const ms = next.when - now;
  const d = Math.floor(ms/86400000), h = Math.floor(ms/3600000)%24, m = Math.floor(ms/60000)%60, s = Math.floor(ms/1000)%60;
  setText(nameEl, tr("Next up: ","Próximo: ") + next.name);
  timeEl.dateTime = next.when.toISOString();
  // More than 2 weeks out, a date ("Jan 27") reads better than a countdown to the minute.
  if(ms > 14*86400000){ setText(timeEl, fmtDateShort(isoOf(next.when))); return; }
  setText(timeEl, d>0 ? (d+"d "+h+"h "+m+"m") : (h+"h "+m+"m "+s+"s"));
}
/* Flickr photos on an event card. Shows a "View photos" button when the event has
   an album link; for a past event with no album yet, a "Photos coming soon" note. */
function eventPhotos(e, now){
  var url = e.photos || e.flickr || "";
  if(/^https?:\/\//.test(url)){
    return '<a class="btn gold evphotos" href="'+clubEsc(url)+'" target="_blank" rel="noopener">'+
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="11" r="2" stroke="currentColor" stroke-width="2"/><path d="M4 18l5-4 3 2 4-4 4 4" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg> View photos</a>';
  }
  if(e.end && e.end < now){ return '<p class="note evphotos-soon">Photos coming soon</p>'; }
  return "";
}
/* Upcoming events — rendered from EVENTS, past events auto-hidden in PST. */
function renderEvents(){
  const grid = document.getElementById("eventList");
  if(!grid) return;
  const now = nowPST();
  const MO = tr(["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], MO_ES);
  const horizon = new Date(now.getTime()+30*86400000); // the next 30 days (5 show, the rest behind "Show more")
  let list = EVENTS.filter(function(e){ return e.end >= now && e.when <= horizon; });
  const homeGames = [];
  // Merge sports games, same rule as the website's Upcoming Events (src/data/useEvents.js):
  // every senior night in the next 14 days, plus the soonest pinned (push=y) game per sport,
  // preferring the Varsity row on the same day.
  try{
    if(typeof sportsGames!=="undefined" && sportsGames){
      const tks = todayKeyPST();
      const nextBySport = {};
      const toItem = function(g, when, m){
        const t = sportTimeMin(g.time); // the real start time, for "Next up"
        // The yearly Bell Game (Football Varsity vs Homestead, see isBellGame) gets its own
        // title, tag and look, like the website.
        const bell = isBellGame(g);
        return { name:bell ? bellGameName(g) : gameName(g),
          when:when, end:new Date(+m[1],+m[2]-1,+m[3],23,59), time:g.time, loc:g.location, desc:"",
          tags:(isSeniorNight(g)?["Sports","Senior Night"]:bell?["Sports","Bell Game"]:["Sports","Featured"]), photos:"", senior:isSeniorNight(g), bell:bell,
          sports:true, at:new Date(+m[1],+m[2]-1,+m[3], t<9999?Math.floor(t/60):8, t<9999?t%60:0) };
      };
      sportsGames.forEach(function(g){
        const senior = isSeniorNight(g);
        if(!g.push && !senior) return;
        if(isResultGame(g, tks)) return;
        const m=String(g.date||"").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(!m) return;
        const when=new Date(+m[1],+m[2]-1,+m[3],8,0);
        // Senior nights show once they are within 14 days (Abir 2026-10-30); pinned games
        // stay in the 30-day window.
        if(senior){ if(when <= new Date(now.getTime()+SENIOR_DAYS*86400000)) list.push(toItem(g, when, m)); return; }
        if(when>horizon) return;
        const prev = nextBySport[g.sport];
        if(!prev || g.date < prev.g.date || (g.date===prev.g.date && levelRank(g.level) < levelRank(prev.g.level))) nextBySport[g.sport] = { g:g, when:when, m:m };
      });
      Object.keys(nextBySport).forEach(function(k){ const v=nextBySport[k]; list.push(toItem(v.g, v.when, v.m)); });
      // Nothing else coming up: show the next 2 home games, so Home never looks empty
      // while teams are playing (a "See all sports" link goes under the list).
      if(!list.length){
        sportsGames.filter(function(g){ return g.home && g.date>=tks && !isResultGame(g, tks); }).sort(byDateTime).slice(0,2).forEach(function(g){
          const m=String(g.date||"").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(!m) return;
          const t=sportTimeMin(g.time);
          const it = toItem(g, new Date(+m[1],+m[2]-1,+m[3], t<9999?Math.floor(t/60):8, t<9999?t%60:0), m);
          it.tags = it.bell ? ["Sports","Bell Game"] : ["Sports", tr("Home","Local")]; it.homeGame = true;
          homeGames.push(it); list.push(it);
        });
      }
    }
  }catch(e){}
  // Days with no classes (FUHSD calendar, NO_CLASSES) in the same window, as their own items.
  const todayIso = isoOf(now), horizonIso = isoOf(horizon);
  NO_CLASSES.forEach(function(r){
    if(r[1] < todayIso || r[0] > horizonIso) return;
    // Skip it when the Events tab already lists this break (same dates, a no-school name), so it
    // never shows twice; the website's useEvents.js does the same.
    const dup = list.some(function(it){
      if(it.sports || !it.when) return false;
      const wi = isoOf(it.when); if(wi < r[0] || wi > r[1]) return false;
      const nm = String(it.name||"").toLowerCase();
      return /\b(break|no school|no classes|holiday|vacation|recess|closed)\b/.test(nm) ||
        r[2].toLowerCase().split(/[^a-z]+/).some(function(w){ return w.length>3 && w!=="week" && nm.indexOf(w)>=0; });
    });
    if(dup) return;
    const a = r[0].split("-"), b = r[1].split("-"), one = r[0]===r[1];
    list.push({ name:tr(r[2], r[3]), when:new Date(+a[0],+a[1]-1,+a[2],8,0), end:new Date(+b[0],+b[1]-1,+b[2],23,59),
      time: one ? tr("All day","Todo el día") : tr(fmtDateShort(r[0])+" to "+fmtDateShort(r[1]), "Del "+fmtDateShort(r[0])+" al "+fmtDateShort(r[1])),
      loc:"", desc: one ? tr("There are no classes that day.","No hay clases ese día.") : tr("There are no classes on these days.","No hay clases esos días."),
      tags:[tr("No school","Sin clases")], photos:"", offday:true });
  });
  homeSportsItems = list.filter(function(it){ return it.sports; });
  homeOffDays = list.filter(function(it){ return it.offday; });
  renderEventsSportsLink(homeGames.length > 0);
  // At most 5 upcoming, soonest first (same as the website); the rest of the next 30 days
  // sit behind "Show more events".
  list = list.sort(function(a,b){ return a.when-b.when; });
  const more = Math.max(0, list.length - EVENTS_MAX);
  renderEventsMore(more);
  if(!list.length){ lastEventsHtml = ""; grid.innerHTML = '<p class="note">'+tr("More events are coming soon.","Pronto habrá más eventos.")+'</p>'; return; }
  const html = (eventsShowAll ? list : list.slice(0, EVENTS_MAX)).map(function(e){
    const meta = [e.time,e.loc].filter(Boolean).map(clubEsc).join(" &middot; ");
    const tags = (e.tags||[]).map(function(t){
      if(t==="Bell Game") return '<span class="tag bell">'+BELL_SVG+clubEsc(t)+'</span>';
      return '<span class="tag'+(t==="Senior Night"?' star':(e.homeGame && t===tr("Home","Local"))?' free':'')+'">'+(t==="Senior Night"?'&#9733; ':'')+clubEsc(t)+'</span>'; }).join("");
    return '<article class="ticket'+(e.senior?' senior':'')+(e.bell?' bell':'')+(e.offday?' offday':'')+'">'+
      '<div class="stub" aria-hidden="true"><span class="mo">'+MO[e.when.getMonth()]+'</span><span class="day">'+e.when.getDate()+'</span></div>'+
      '<div class="body"><h3>'+clubEsc(e.name)+'</h3>'+
      (meta?'<p class="meta">'+meta+'</p>':"")+
      (e.desc?'<p>'+clubEsc(e.desc)+'</p>':"")+
      tags+(e.offday?'':eventPhotos(e,now))+(NATIVE && !e.offday ? nativeActions(e) : '')+'</div></article>';
  }).join("");
  if(html === lastEventsHtml) return; // nothing changed: don't replay the card animation
  lastEventsHtml = html;
  grid.innerHTML = html;
  staggered.delete("eventList"); staggerOnce("eventList");
}
let lastEventsHtml = "";
let homeOffDays = [];
let homeSportsItems = []; // every sports item on the Home list (Next up counts them all)
const EVENTS_MAX = 5;
// "See all sports" under the Home list, shown when Home falls back to the next home games.
function renderEventsSportsLink(on){
  const grid = document.getElementById("eventList"); if(!grid) return;
  let box = document.getElementById("eventSports");
  if(!box){
    box = document.createElement("div"); box.id = "eventSports"; box.className = "evmore"; box.style.cssText = "margin-top:var(--space-3); text-align:center";
    const after = document.getElementById("eventMore") || grid;
    after.parentNode.insertBefore(box, after.nextSibling);
  }
  box.hidden = !on;
  const html = on ? '<a class="btn ghost" href="#sports" data-nav="sports">'+tr("See all sports","Ver todos los deportes")+'</a>' : "";
  if(box.innerHTML !== html) box.innerHTML = html;
}
let eventsShowAll = false;
// The "Show more events" toggle under the Home list (created here, so index.html stays as is).
function renderEventsMore(more){
  const grid = document.getElementById("eventList"); if(!grid) return;
  let box = document.getElementById("eventMore");
  if(!box){
    box = document.createElement("div"); box.id = "eventMore"; box.className = "evmore"; box.style.cssText = "margin-top:var(--space-3); text-align:center";
    grid.parentNode.insertBefore(box, grid.nextSibling);
    box.addEventListener("click", function(e){
      if(!e.target.closest("button")) return;
      eventsShowAll = !eventsShowAll; lastEventsHtml = ""; renderEvents();
    });
  }
  box.hidden = !more;
  if(!more) return;
  const key = fhLang+"|"+eventsShowAll+"|"+more;
  if(box.dataset.key===key) return; // a refresh that changes nothing leaves the button (and focus) alone
  box.dataset.key = key;
  keepFocus(box, function(){
    box.innerHTML = '<button type="button" class="btn ghost" aria-controls="eventList" aria-expanded="'+eventsShowAll+'">'+
      '<span>'+(eventsShowAll ? "Show fewer events" : "Show more events")+'</span>'+
      (eventsShowAll ? '' : ' <span class="tag" style="margin:0 0 0 6px">+'+more+'</span>')+'</button>';
  });
}
/* Live events feed — the "Events" tab through the website proxy (see SHEET_PROXY), so
   any edit shows up on the app. EVERY dated row shows (read BY NAME, never gid=0, which
   falls back to Config). Opt-out: put no/hide in an optional "hide" column to skip a
   row. Red/featured is emphasis only. */
const EVENTS_SHEET = SHEET_PROXY + "Events";
function parseEvDate(s,isEnd){
  const m = normSheetDate(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m) return null;
  return isEnd ? new Date(+m[1],+m[2]-1,+m[3],23,59) : new Date(+m[1],+m[2]-1,+m[3],8,0);
}
// Start time from the Events tab's time column, so "Next up" counts down to the event
// itself: "6:15-8:15 PM" -> 6:15 PM, "Evening" -> 6 PM, "Lunch" -> 12:45 PM; else 8 AM.
function withStartTime(d, time){
  if(!d) return d;
  const s = String(time||"");
  let h = null, mi = 0;
  const range = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[-\u2013]\s*\d{1,2}(?::\d{2})?\s*(am|pm)/i);
  const one = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if(range){
    h = +range[1]%12 + (/pm/i.test(range[3]||range[4]) ? 12 : 0); mi = +(range[2]||0);
    // "11:30-1 PM" crosses noon: with one AM/PM at the end, a start later than the end is the other half.
    if(!range[3]){ const eh = s.match(/[-\u2013]\s*(\d{1,2})(?::(\d{2}))?/); const end = +eh[1]%12 + (/pm/i.test(range[4]) ? 12 : 0); if(h*60+mi > end*60+(+(eh[2]||0)) && h>=12) h -= 12; }
  }
  else if(one){ h = +one[1]%12 + (/pm/i.test(one[3]) ? 12 : 0); mi = +(one[2]||0); }
  else if(/evening|night/i.test(s)) h = 18;
  else if(/lunch/i.test(s)){ h = 12; mi = 45; }
  else if(/after school/i.test(s)){ h = 15; mi = 50; }
  if(h===null) return d;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, mi);
}
async function syncEventsSheet(){
  if(!EVENTS_SHEET) return;
  try{
    const rows = parseSheetRows(await fetchCsv(EVENTS_SHEET, 10000)); if(rows.length<2) return;
    const head = rows[0].map(function(h){ return String(h).trim().toLowerCase(); });
    const gi = function(n){ return head.indexOf(n); };
    const col = function(r,n){ const i=gi(n); return i>=0?String(r[i]||"").trim():""; };
    const list = [];
    for(let i=1;i<rows.length;i++){ const r=rows[i]; const name=col(r,"name"); const when=withStartTime(parseEvDate(col(r,"date"),false), col(r,"time")); if(!name||!when) continue;
      if(/^(no|n|false|0|hide|hidden|off|skip)$/i.test(col(r,"hide"))) continue; // opt-out
      let end = parseEvDate(col(r,"enddate"),true);
      if(end && end < when) end = null; // an end typed before the start
      end = end || new Date(when.getFullYear(),when.getMonth(),when.getDate(),23,59);
      const tags = col(r,"tags").split(/[;,]/).map(function(t){return t.trim();}).filter(Boolean).map(clubCap);
      const feat = /^(yes|true|1|x|red|y)$/i.test(col(r,"featured"));
      list.push({ name:name, when:when, end:end, time:col(r,"time"), loc:col(r,"location")||col(r,"place"), desc:col(r,"description")||col(r,"desc"), tags:tags, featured:feat, photos:col(r,"photos")||col(r,"flickr") });
    }
    if(!list.length || looksCutOff("events", list.length, eventsCurated ? EVENTS.length : 0)) return;
    eventsCurated = true;
    EVENTS = list.sort(function(a,b){ return a.when-b.when; }); // opt-out: show every event, hidden ones already skipped
    try{ localStorage.setItem(EVENTS_CACHE_KEY, JSON.stringify({ t:Date.now(), events:EVENTS.map(function(e){ return Object.assign({}, e, { when:e.when.getTime(), end:e.end.getTime() }); }) })); }catch(e){}
    renderEvents(); tickCountdown();
  }catch(e){ /* offline or the proxy is down: keep the last good events on screen */ }
}
// Last good Events tab, so a repeat visit paints real events instantly (and keeps them
// if the network fails) instead of the built-in seed.
const EVENTS_CACHE_KEY = "fh_events_v1";
(function restoreEventsCache(){
  try{
    const c = JSON.parse(localStorage.getItem(EVENTS_CACHE_KEY)||"null");
    if(c && Array.isArray(c.events) && c.events.length){
      c.events = c.events.filter(function(e){ return e && typeof e.name==="string" && isFinite(e.when) && isFinite(e.end) && (!e.tags || Array.isArray(e.tags)); });
      if(!c.events.length) return;
      EVENTS = c.events.map(function(e){ return Object.assign({}, e, { when:new Date(e.when), end:new Date(e.end) }); });
      eventsCurated = true;
    }
  }catch(e){}
})();

/* =====================================================
   Live bell-schedule clock + special-schedule sync
===================================================== */
/* =====================================================
   Sports — the full season from the Sports tab (through SHEET_PROXY).
   A sport shows while it's in season OR has a game in the last week or the next
   3 weeks, so November finals and playoffs don't vanish on Nov 1. Featured (push=y)
   games lead the All sports view. Senior nights come only from the sheet (its
   seniorNight column, which SportsSync fills, or "senior night" in the title).
===================================================== */
const SPORTS_SHEET = SHEET_PROXY + "Sports";
let sportsGames = null, sportsUpdatedLabel = "", sportFilter = "all", sportLevel = "all", sportsShowAll = false, sportsResultsAll = false, sportsExtra = 0;
let sportsFetching = false, sportsFetchedAt = 0, sportsSig = "", sportsRetry = 0, sportsRetryTimer = null;

const SPORT_ORDER = ["Football","Cross Country","Field Hockey","Flag Football","Girls Tennis","Girls Volleyball","Boys Water Polo","Girls Water Polo","Boys Basketball","Girls Basketball","Boys Soccer","Girls Soccer","Wrestling","Badminton","Baseball","Softball","Golf","Swimming & Diving","Boys Tennis","Track & Field","Boys Volleyball"];
function sportRank(s){ const i = SPORT_ORDER.indexOf(s); return i<0 ? 900 : i; }
function levelRank(l){ return /varsity/i.test(l)?0 : /jv/i.test(l)?1 : /frosh|fresh/i.test(l)?2 : 3; }
// "JV/Varsity", "Boys Varsity/Girls Varsity", "Varsity & JV" -> ["JV","Varsity"]. A blank level
// or "All" gives [], which fits every level filter.
function levelParts(l){
  const out = [];
  String(l||"").split(/[\/,&+]|\band\b/i).forEach(function(p){
    p = p.trim(); if(!p || /^all$/i.test(p)) return;
    const n = /varsity/i.test(p) ? "Varsity" : /\bjv\b|junior/i.test(p) ? "JV" : /frosh|fresh/i.test(p) ? "Frosh" : p;
    if(out.indexOf(n)<0) out.push(n);
  });
  return out;
}
function levelFits(g){ if(sportLevel==="all") return true; const parts = levelParts(g.level); return !parts.length || parts.indexOf(sportLevel)>=0; }
function eventNoun(sport, plural){
  const s = String(sport||"");
  if(/cross country|track|swim|dive|wrestl/i.test(s)) return plural?"meets":"meet";
  if(/tennis|badminton|golf/i.test(s)) return plural?"matches":"match";
  return plural?"games":"game";
}
// Spanish nouns for the same three kinds (competencia is feminine; the others aren't).
function eventNounEs(sport, plural){
  const s = String(sport||"");
  if(/cross country|track|swim|dive|wrestl/i.test(s)) return plural?"competencias":"competencia";
  if(/tennis|badminton|golf/i.test(s)) return plural?"encuentros":"encuentro";
  return plural?"partidos":"partido";
}
function isMeetSport(s){ return /cross country|track|swim|dive|wrestl/i.test(String(s||"")); }
// Meets and games with no home/away yet (playoffs, league finals) show the name alone.
function oppText(sport, opponent, homeAway){
  if(!opponent) return "TBA";
  if(isMeetSport(sport) || !String(homeAway||"").trim()) return clubEsc(opponent);
  return (/away/i.test(homeAway)?tr("at ","en "):"vs ")+clubEsc(opponent);
}
function sportTimeMin(t){ const m=String(t||"").match(/(\d+):(\d+)\s*(AM|PM)/i); if(!m) return 9999; let h=+m[1]%12; if(/PM/i.test(m[3])) h+=12; return h*60+(+m[2]); }
function isoOf(d){ return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2); }
function todayKeyPST(){ return isoOf(nowPST()); }
function isoAddDays(iso, n){ const m=String(iso).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? isoOf(new Date(+m[1],+m[2]-1,+m[3]+n)) : iso; }
function normIsoDate(s){ return normSheetDate(s); }

/* Seasons: month-based, plus anything with a game near today (see activeSports). */
const SEASON_OF = {};
[["fall",["Football","Cross Country","Field Hockey","Flag Football","Girls Tennis","Girls Volleyball","Boys Water Polo","Girls Water Polo"]],
 ["winter",["Boys Basketball","Girls Basketball","Boys Soccer","Girls Soccer","Wrestling"]],
 ["spring",["Badminton","Baseball","Softball","Golf","Swimming & Diving","Boys Tennis","Track & Field","Boys Volleyball"]]
].forEach(function(pair){ pair[1].forEach(function(s){ SEASON_OF[s]=pair[0]; }); });
function currentSeason(){ const m=nowPST().getMonth()+1; if(m>=8&&m<=10) return "fall"; if(m>=11||m<=2) return "winter"; return "spring"; }
function sportSeason(s){ return SEASON_OF[s]||"other"; }
// In-season sports, plus an off-season sport only while it still has a game or meet coming up
// in the next 3 weeks (playoffs). A finished season leaves the day after its last event
// (Abir 2026-11-20: Cross Country was still shown a week after CCS Finals).
function activeSports(){
  const today = todayKeyPST(), hi = isoAddDays(today,21), season = currentSeason();
  const set = {};
  sportsGames.forEach(function(g){ if(sportSeason(g.sport)===season || (g.date>=today && g.date<=hi && !isResultGame(g,today))) set[g.sport]=1; });
  return Object.keys(set).sort(function(a,b){ return sportRank(a)-sportRank(b) || a.localeCompare(b); });
}
const SPORT_SLUG = {"Football":"football","Cross Country":"cross-country","Field Hockey":"field-hockey","Flag Football":"flag-football","Girls Tennis":"girls-tennis","Girls Volleyball":"girls-volleyball","Boys Water Polo":"boys-water-polo","Girls Water Polo":"girlswaterpolo","Boys Basketball":"boys-basketball","Girls Basketball":"girls-basketball","Boys Soccer":"boys-soccer","Girls Soccer":"girls-soccer","Wrestling":"wrestling","Badminton":"badminton","Baseball":"baseball","Softball":"softball","Golf":"golf","Swimming & Diving":"swimming-and-diving","Boys Tennis":"boys-tennis","Track & Field":"track-and-field","Boys Volleyball":"boys-volleyball"};
function sportPage(s){ return "https://www.fremonthsathletics.org/" + (SPORT_SLUG[s]||""); }

const EVENTS_API = "https://www.fremontasb.org/api/events";
var SPORTS_SKELETON = '<div class="grid cols2">' +
  '<div class="ticket skel"><div class="stub"></div><div class="body"><span class="skl w60"></span><span class="skl w40"></span><span class="skl w80"></span></div></div>'.repeat(4) +
  '</div>';
// Scores for pinned and senior-night games: the website merges the athletics results feed
// server-side and CDN-caches it. Matched on sport + date + level only, so a JV score can
// never land on the Varsity game.
async function loadSportsScoresFast(){
  try{
    const res = await fetch(EVENTS_API); if(!res.ok) return;
    const data = await res.json();
    const games = Array.isArray(data.games) ? data.games : [];
    if(!games.length || !sportsGames) return;
    const key = function(x){ return [x.sport, x.date, x.level].join("|").toLowerCase(); };
    const map = {};
    games.forEach(function(x){ if(x.score) map[key(x)] = x.score; });
    let hit = false;
    sportsGames.forEach(function(g){
      if(g.score) return;
      const r = map[key(g)];
      if(r){ g.score = r; g.section = "result"; hit = true; }
    });
    if(hit){ writeSportsCache(); renderSports(); if(typeof renderEvents==="function") renderEvents(); }
  }catch(e){}
}
// The parsed schedule is cached so Sports paints instantly on open, at any age (the
// "Schedule updated" line says how fresh it is), then refreshes in the background.
const SPORTS_CACHE_KEY = "fh_sports_v4";
function readSportsCache(){
  try{
    localStorage.removeItem("fh_sports_v2"); localStorage.removeItem("fh_sports_v3"); // older shapes
    const c = JSON.parse(localStorage.getItem(SPORTS_CACHE_KEY)||"null");
    if(c && Array.isArray(c.games)) c.games = c.games.filter(function(g){ return g && typeof g.sport==="string" && typeof g.date==="string"; });
    if(c && Array.isArray(c.games) && c.games.length) return c;
  }catch(e){}
  return null;
}
function writeSportsCache(){
  try{ if(sportsGames && sportsGames.length) localStorage.setItem(SPORTS_CACHE_KEY, JSON.stringify({ t:Date.now(), games:sportsGames, label:sportsUpdatedLabel })); }catch(e){}
}
function updateSportsStamp(){
  const upd = document.getElementById("sportsUpdated");
  if(upd) setText(upd, "");
}
// force=true always refetches; otherwise a fetch from the last minute is reused.
async function loadSports(force){
  if(!sportsGames){
    const c = readSportsCache();
    if(c){
      sportsGames = c.games; sportsUpdatedLabel = c.label||""; sportsSig = JSON.stringify(c.games);
      renderSports(); if(typeof renderEvents==="function") renderEvents();
    }
  }
  if(sportsFetching) return;
  if(!force && sportsFetchedAt && Date.now()-sportsFetchedAt < 60000) return;
  sportsFetching = true;
  const b0 = document.getElementById("sportsBody");
  if(b0 && !sportsGames && !/ticket/.test(b0.innerHTML)) b0.innerHTML = SPORTS_SKELETON;
  try{
    const parsed = rowsToGames(parseSheetRows(await fetchCsv(SPORTS_SHEET, 10000)));
    if(!parsed.games.length) throw new Error("no games in the Sports tab");
    if(looksCutOff("sports", parsed.games.length, sportsGames ? sportsGames.length : 0)) throw new Error("cut off");
    sportsFetchedAt = Date.now(); sportsRetry = 0; clearTimeout(sportsRetryTimer);
    sportsUpdatedLabel = parsed.label || sportsUpdatedLabel;
    const sig = JSON.stringify(parsed.games);
    if(sig !== sportsSig || !sportsGames){
      // Only replace (and re-render) when the sheet actually changed, so an open
      // dropdown or a scrolled list isn't disturbed by a background refresh.
      sportsGames = parsed.games; sportsSig = sig;
      writeSportsCache();
      renderSports();
      if(typeof renderEvents==="function") renderEvents();
    } else { writeSportsCache(); updateSportsStamp(); }
    loadSportsScoresFast();
  }catch(e){
    scheduleSportsRetry(); // keep whatever is on screen; try again quietly
  }finally{
    sportsFetching = false;
  }
}
function scheduleSportsRetry(){
  const delays = [5000, 20000, 60000];
  clearTimeout(sportsRetryTimer);
  if(sportsRetry < delays.length) sportsRetryTimer = setTimeout(function(){ loadSports(true); }, delays[sportsRetry++]);
  if(!sportsGames && sportsRetry >= 2){
    // Nothing cached and the first tries failed: a calm note instead of an endless skeleton.
    const b = document.getElementById("sportsBody");
    if(b) b.innerHTML = '<p class="note">The schedule will show here in a moment. Every team\'s full schedule is also on <a href="https://www.fremonthsathletics.org" target="_blank" rel="noopener">fremonthsathletics.org</a>.</p>';
  }
}
function rowsToGames(rows){
  let label = "";
  if(!rows || rows.length<2) return { games:[], label:"" };
  const head = rows[0].map(function(h){ return String(h).trim().toLowerCase(); });
  const gi = function(n){ return head.indexOf(n); };
  const col = function(r,n){ const i=gi(n); return i>=0?String(r[i]||"").trim():""; };
  // SportsSync stamps "Auto-updated Oct 12, 2026 12:38 PM — 432 rows" in the header row.
  rows[0].forEach(function(c){ const m=String(c||"").match(/Auto-updated\s+(.*)/); if(m) label = m[1].replace(/\s+—.*/,"").replace(/,\s*\d{4}\s+/,", ").trim(); });
  const out = [];
  for(let i=1;i<rows.length;i++){ const r=rows[i];
    const sport = col(r,"sport"), date = normIsoDate(col(r,"date"));
    if(!sport || !date) continue;
    if(/rancho\s*san\s*antonio/i.test(r.join(" "))) continue; // Rancho San Antonio = XC practice, not an event
    const title = col(r,"title"), sn = col(r,"seniornight"), ha = col(r,"homeaway");
    out.push({
      sport:sport, date:date, time:col(r,"time"), level:col(r,"level"),
      home:/home/i.test(ha), homeAway:ha,
      opponent:(function(o){ o=String(o||"").replace(/^\s*(vs\.?|at)\s+/i,"").trim(); return /^opponent$/i.test(o)?"":o; })(col(r,"opponent")),
      location:col(r,"location"), type:col(r,"type"), title:title,
      section:col(r,"section").toLowerCase(), score:col(r,"score"),
      senior: sheetYes(sn) || /senior\s*night/i.test(sn) || /senior\s*night/i.test(title),
      push: sheetYes(gi("push")>=0 ? col(r,"push") : r[0]),
      kind:col(r,"kind") || (/scrimmage/i.test(col(r,"type"))?"Scrimmage":"Game"),
      league:/\bleague\b/i.test(col(r,"type")) && !/\bnon[\s-]*league\b/i.test(col(r,"type"))
    });
  }
  // Defensive de-dup of feed twins: same sport, date, level and start time (meets: any
  // time) AND the same opponent, or one side is a placeholder. Tournament days with
  // several opponents stay separate games.
  const placeholder = function(o){ return !o || /^(tba|tbd|meet|opponent|at opponent)$/i.test(o); };
  const richness = function(x){ return (x.opponent?2:0)+(x.score?1:0)+(x.time?0.5:0)+String(x.opponent||"").length*0.001; };
  const groups = {}, dd = [];
  out.forEach(function(g){
    const base = [g.sport, g.date, g.level, isMeetSport(g.sport)?"":g.time].join("|").toLowerCase();
    const list = groups[base] || (groups[base] = []);
    const opp = String(g.opponent||"").toLowerCase();
    let hit = null;
    for(let j=0;j<list.length;j++){ const co = String(list[j].opponent||"").toLowerCase(); if(co===opp || placeholder(co) || placeholder(opp)){ hit = list[j]; break; } }
    if(!hit){ list.push(g); dd.push(g); return; }
    const push = hit.push||g.push, senior = hit.senior||g.senior, score = hit.score||g.score;
    if(richness(g) > richness(hit)) Object.assign(hit, g);
    hit.push = push; hit.senior = senior; if(!hit.score) hit.score = score;
  });
  return { games:dd, label:label };
}
// The yearly Bell Game is Varsity Football vs Homestead. SportsSync rewrites the sheet's
// title ("Football Varsity Away vs Homestead"), so match the sport, level and opponent too,
// not only a title that says "Bell Game". Same rule as the website (src/data/useEvents.js
// isBellGame): Flag Football and the JV, frosh and sophomore games are not the Bell Game, and a
// Football vs Homestead row with no level yet counts.
function isBellGame(g){
  if(!g) return false;
  if(/bell\s*game/i.test(String(g.title||""))) return true;
  const sport = String(g.sport||""), level = String(g.level||"")+" "+String(g.title||"");
  return /\bfootball\b/i.test(sport) && !/\bflag\b/i.test(sport)
    && /homestead/i.test(String(g.opponent||""))
    && !/\b(jv|junior\s*varsity|frosh|freshman|freshmen|f\/s|sophomore)\b/i.test(level)
    && (/\bvarsity\b/i.test(level) || !String(g.level||"").trim());
}
// A game's plain card title: "Football Varsity vs Los Altos", "Football JV at Homestead",
// "Cross Country: SCVAL #3".
function gameName(g){
  return g.sport+(g.level?(" "+g.level):"")+(g.opponent?(isMeetSport(g.sport)?(": "+g.opponent):(/away/i.test(g.homeAway)?tr(" at "," en "):" vs ")+g.opponent):"");
}
// "Bell Game: Football at Homestead" (away) or "Bell Game: Football vs Homestead" (home), like
// the website's bellGameTitle. A row with no home/away yet reads "vs" unless its location is
// Homestead's. A row that is the Bell Game only by its title keeps its own game title.
function bellGameName(g){
  if(!/homestead/i.test(String(g.opponent||""))) return "Bell Game: "+gameName(g);
  const ha = String(g.homeAway||"").trim();
  const away = /away/i.test(ha) || (!ha && /homestead/i.test(String(g.location||"")));
  return "Bell Game: Football "+(away?tr("at ","en "):"vs ")+"Homestead";
}
const BELL_SVG = '<svg class="bell-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a1.5 1.5 0 0 0-1.5 1.5v.6A6.5 6.5 0 0 0 5.5 10.5v4.2L3.6 17.4A1 1 0 0 0 4.4 19h15.2a1 1 0 0 0 .8-1.6l-1.9-2.7v-4.2a6.5 6.5 0 0 0-5-6.4v-.6A1.5 1.5 0 0 0 12 2Zm-2.5 18a2.5 2.5 0 0 0 5 0h-5Z"/></svg>';
function isSeniorNight(g){ return !!(g && (g.senior || /senior\s*(night|day)/i.test(String(g.title||"")))); }
const SP_MO=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MO_ES=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
function fmtDateShort(date){ const m=String(date||"").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return m?tr(SP_MO[+m[2]-1]+" "+(+m[3]), (+m[3])+" "+MO_ES[+m[2]-1]):"TBA"; }
// A game is a result once athletics marks it one, a score is in, its day has passed, or
// it started more than 3 hours ago today.
function isResultGame(g, today){
  today = today || todayKeyPST();
  if(g.section==="result" || String(g.score||"").trim()) return true;
  if(!g.date || g.date > today) return false;
  if(g.date < today) return true;
  const t = sportTimeMin(g.time); if(t>=9999) return false;
  const n = nowPST(); return n.getHours()*60+n.getMinutes() >= t+180;
}
function byDateTime(a,b){ return String(a.date).localeCompare(String(b.date)) || sportTimeMin(a.time)-sportTimeMin(b.time); }
function resultLine(g){
  const sc = String(g.score||"").trim();
  if(sc) return 'Final: '+clubEsc(sc);
  if(/scrimmage/i.test(g.kind||g.type||"")) return "";
  if(isMeetSport(g.sport)) return '<a href="'+sportPage(g.sport)+'" target="_blank" rel="noopener">Results on the team page</a>';
  return (g.date && g.date < isoAddDays(todayKeyPST(),-3)) ? "Score not posted yet" : "Score coming soon";
}
/* Sport and Level filters: an in-page dropdown (a button plus a listbox) instead of a
   native <select>. The list opens directly under its field inside the page flow, so CSS
   zoom (Large text) or an embedded browser can't put it somewhere else. A background
   refresh never rebuilds or closes an open list: new options wait until it closes.
   Keys: Enter, Space or the arrows open it; arrows, Home and End move; Enter or Space
   picks; Escape or Tab closes and returns focus to the field; typing a letter jumps. */
const DROPDOWNS = {};
function ddInit(id, onPick){
  const btn = document.getElementById(id), list = document.getElementById(id+"List");
  if(!btn || !list) return;
  const dd = DROPDOWNS[id] = { id:id, btn:btn, list:list, wrap:btn.parentNode, items:[], value:"all", key:"", open:false, pending:null, active:0, onPick:onPick };
  btn.addEventListener("click", function(){ if(dd.open) ddClose(dd, true); else ddOpen(dd); });
  // Safari and iOS don't focus a pressed button, they just blur the open list, which would
  // close it before the click reopens it. Keeping focus in the list lets the click close it.
  btn.addEventListener("mousedown", function(e){ if(dd.open) e.preventDefault(); });
  btn.addEventListener("keydown", function(e){
    if(e.key==="ArrowDown" || e.key==="ArrowUp"){ e.preventDefault(); ddOpen(dd); }
  });
  list.addEventListener("click", function(e){
    const o = e.target.closest && e.target.closest('[role="option"]');
    if(o) ddPick(dd, +o.getAttribute("data-i"));
  });
  list.addEventListener("mousemove", function(e){
    const o = e.target.closest && e.target.closest('[role="option"]');
    if(o && +o.getAttribute("data-i")!==dd.active) ddActive(dd, +o.getAttribute("data-i"), false);
  });
  list.addEventListener("keydown", function(e){
    const n = dd.items.length, k = e.key;
    if(k==="ArrowDown"){ e.preventDefault(); ddActive(dd, Math.min(n-1, dd.active+1), true); }
    else if(k==="ArrowUp"){ e.preventDefault(); ddActive(dd, Math.max(0, dd.active-1), true); }
    else if(k==="Home"){ e.preventDefault(); ddActive(dd, 0, true); }
    else if(k==="End"){ e.preventDefault(); ddActive(dd, n-1, true); }
    else if(k==="PageDown"){ e.preventDefault(); ddActive(dd, dd.active+5, true); }
    else if(k==="PageUp"){ e.preventDefault(); ddActive(dd, dd.active-5, true); }
    else if(k==="Enter" || k===" "){ e.preventDefault(); ddPick(dd, dd.active); }
    else if(k==="Escape"){ e.preventDefault(); ddClose(dd, true); }
    else if(k==="Tab"){ ddClose(dd, true); } // focus goes back to the field, then Tab moves on from there
    else if(k.length===1 && /\S/.test(k)){
      const q = k.toLowerCase();
      for(let j=1;j<=n;j++){ const i=(dd.active+j)%n; if(String(dd.items[i].label).toLowerCase().charAt(0)===q){ ddActive(dd, i, true); break; } }
    }
  });
  list.addEventListener("focusout", function(e){
    if(dd.open && !(e.relatedTarget && dd.wrap.contains(e.relatedTarget))) ddClose(dd, false);
  });
}
// Outside tap or click closes an open list without moving focus.
document.addEventListener("pointerdown", function(e){
  Object.keys(DROPDOWNS).forEach(function(id){ const dd=DROPDOWNS[id]; if(dd.open && !dd.wrap.contains(e.target)) ddClose(dd, false); });
});
function ddRender(dd){
  dd.list.innerHTML = dd.items.map(function(it, i){
    return '<li role="option" class="dd-opt" id="'+dd.id+'-opt'+i+'" data-i="'+i+'" aria-selected="'+(it.v===dd.value)+'">'+
      '<span class="dd-name">'+clubEsc(it.label)+'</span>'+
      (it.count!=null ? '<span class="dd-count">'+it.count+' '+tr("upcoming","próximos")+'</span>' : '')+'</li>';
  }).join("");
}
function ddLabel(dd){
  const it = dd.items.filter(function(x){ return x.v===dd.value; })[0];
  const val = dd.btn.querySelector(".dd-val");
  if(val) setText(val, it ? it.label : "");
}
// items: [{ v, label, count }]. Safe to call on every render.
function ddSet(id, items, value){
  const dd = DROPDOWNS[id]; if(!dd) return;
  if(dd.open){ dd.pending = { items:items, value:value }; return; }
  const key = JSON.stringify(items);
  if(key!==dd.key || value!==dd.value){ dd.items = items; dd.value = value; dd.key = key; ddRender(dd); }
  ddLabel(dd);
}
function ddActive(dd, i, scroll){
  if(!dd.items.length) return;
  i = Math.max(0, Math.min(dd.items.length-1, i));
  const prev = dd.list.querySelector(".dd-opt.active"); if(prev) prev.classList.remove("active");
  const o = document.getElementById(dd.id+"-opt"+i);
  dd.active = i;
  if(!o) return;
  o.classList.add("active");
  dd.list.setAttribute("aria-activedescendant", o.id);
  if(scroll){ // keep the active row in view inside the list, without moving the page
    const top = o.offsetTop, bottom = top + o.offsetHeight, L = dd.list;
    if(top < L.scrollTop) L.scrollTop = top - 4;
    else if(bottom > L.scrollTop + L.clientHeight) L.scrollTop = bottom - L.clientHeight + 4;
  }
}
function ddOpen(dd){
  if(dd.open) return;
  Object.keys(DROPDOWNS).forEach(function(id){ if(DROPDOWNS[id].open) ddClose(DROPDOWNS[id], false); });
  dd.open = true;
  dd.btn.setAttribute("aria-expanded", "true");
  dd.list.hidden = false;
  document.body.classList.add("dd-open"); // hides the Ask Felipe button over the list
  let i = 0; dd.items.forEach(function(x, j){ if(x.v===dd.value) i = j; });
  dd.list.scrollTop = 0;
  ddActive(dd, i, true);
  dd.list.focus({ preventScroll:true });
  // If the list runs past the bottom nav, scroll the page just enough to show it.
  const r = dd.list.getBoundingClientRect(), navH = 76;
  if(r.bottom > window.innerHeight - navH){
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: Math.min(r.bottom - (window.innerHeight - navH), r.top - 80), behavior: reduce ? "auto" : "smooth" });
  }
}
function ddClose(dd, refocus){
  if(!dd.open) return;
  dd.open = false;
  dd.btn.setAttribute("aria-expanded", "false");
  dd.list.hidden = true;
  document.body.classList.remove("dd-open");
  dd.list.removeAttribute("aria-activedescendant");
  if(refocus) dd.btn.focus();
  if(dd.pending){ const p = dd.pending; dd.pending = null; ddSet(dd.id, p.items, p.value); }
}
function ddPick(dd, i){
  const it = dd.items[i]; if(!it) return;
  const changed = it.v!==dd.value;
  ddClose(dd, true);
  if(changed){ dd.value = it.v; ddRender(dd); ddLabel(dd); dd.onPick(it.v); }
}

function renderSports(){
  const body = document.getElementById("sportsBody");
  if(!body) return;
  const filters = document.getElementById("sportFilters");
  if(!sportsGames || !sportsGames.length){ if(filters) filters.hidden = true; updateSportsStamp(); return; }
  if(filters) filters.hidden = false;
  const today = todayKeyPST();
  const sports = activeSports();
  if(sportFilter!=="all" && sports.indexOf(sportFilter)<0) sportFilter = "all";

  // Each option shows how many upcoming games it has.
  const upNow = sportsGames.filter(function(g){ return !isResultGame(g,today); });
  const upOf = function(s){ return upNow.filter(function(g){ return g.sport===s; }).length; };
  ddSet("sportSelect", [{ v:"all", label:tr("All sports","Todos los deportes"), count:upNow.filter(function(g){ return sports.indexOf(g.sport)>=0; }).length }]
    .concat(sports.map(function(s){ return { v:s, label:s, count:upOf(s) }; })), sportFilter);
  const levelPool = sportsGames.filter(function(g){ return sportFilter==="all" ? sports.indexOf(g.sport)>=0 : g.sport===sportFilter; });
  const levels = [];
  levelPool.forEach(function(g){ levelParts(g.level).forEach(function(p){ if(levels.indexOf(p)<0) levels.push(p); }); });
  levels.sort(function(a,b){ return levelRank(a)-levelRank(b) || a.localeCompare(b); });
  if(sportLevel!=="all" && levels.indexOf(sportLevel)<0) sportLevel = "all";
  const levelUp = levelPool.filter(function(g){ return !isResultGame(g,today); });
  const upAtLevel = function(l){ return levelUp.filter(function(g){ const p=levelParts(g.level); return !p.length || p.indexOf(l)>=0; }).length; };
  ddSet("levelSelect", [{ v:"all", label:tr("All levels","Todos los niveles"), count:levelUp.length }]
    .concat(levels.map(function(l){ return { v:l, label:l, count:upAtLevel(l) }; })), sportLevel);
  updateSportsStamp();

  function gameCard(g, isResult){
    const sr = isSeniorNight(g), bell = isBellGame(g);
    const m = String(g.date||"").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    const mo = m?tr(SP_MO[+m[2]-1], MO_ES[+m[2]-1]):"TBA", day = m?+m[3]:"";
    const tags = [];
    if(String(g.homeAway||"").trim()) tags.push('<span class="tag'+(g.home?' free':'')+'">'+(g.home?tr('Home','Local'):tr('Away','Visitante'))+'</span>');
    if(g.league) tags.push('<span class="tag">League</span>');
    if(/scrimmage/i.test(g.kind||g.type||"")) tags.push('<span class="tag">Scrimmage</span>');
    if(g.push) tags.unshift('<span class="tag star">&#9733; Featured</span>');
    if(bell) tags.unshift('<span class="tag bell">'+BELL_SVG+'Bell Game</span>');
    if(sr) tags.unshift('<span class="tag star">&#9733; Senior Night</span>');
    const line2 = isResult ? resultLine(g) : [g.time, g.location].filter(Boolean).map(clubEsc).join(" &middot; ");
    const vs = bell ? clubEsc(g.level||"") : g.opponent ? oppText(g.sport, g.opponent, g.homeAway) : "";
    return '<article class="ticket'+(sr?' senior':'')+(bell?' bell':'')+'" tabindex="-1"><div class="stub" aria-hidden="true"><span class="mo">'+mo+'</span><span class="day">'+day+'</span></div>'+
      '<div class="body"><h4 class="tkh">'+(bell?clubEsc(bellGameName(g)):(clubEsc(g.sport||"")+(g.level?(' &middot; '+clubEsc(g.level)):"")))+'</h4>'+
      (vs?('<p class="meta">'+vs+'</p>'):"")+
      (line2?('<p>'+line2+'</p>'):"")+
      tags.join(" ")+(NATIVE && !isResult ? nativeActions(gameRemindItem(g)) : '')+'</div></article>';
  }
  const sechead = function(id, text){ return '<h3 class="subhead" id="'+id+'">'+text+'</h3>'; };
  const byDateLevel = function(a,b){ return String(a.date).localeCompare(String(b.date)) || levelRank(a.level)-levelRank(b.level) || sportTimeMin(a.time)-sportTimeMin(b.time); };
  let html = "";

  const SPORTS_FIRST = 4, SPORTS_STEP = 10;
  const moreBtn = function(left){ return '<div class="moreline"><button type="button" class="btn ghost" id="sportsViewAll">'+tr('Show '+Math.min(left,SPORTS_STEP)+' more','Ver '+Math.min(left,SPORTS_STEP)+' más')+'</button><span class="note">'+tr(left+' more coming up',left+' más por venir')+'</span></div>'; };
  if(sportFilter==="all"){
    // Featured (push=y): the next pinned game per sport (Varsity first on the same day),
    // then pinned results from the last 7 days. At most 2 of each, so the page stays short.
    const pushed = sportsGames.filter(function(g){ return g.push && levelFits(g); });
    const seen = {}, pu = [];
    pushed.filter(function(g){ return !isResultGame(g,today); }).sort(byDateLevel).forEach(function(g){ if(!seen[g.sport] && pu.length<2){ seen[g.sport]=1; pu.push(g); } });
    const weekAgo = isoAddDays(today,-7);
    const pr = pushed.filter(function(g){ return isResultGame(g,today) && g.date>=weekAgo; })
      .sort(function(a,b){ return String(b.date).localeCompare(String(a.date)) || levelRank(a.level)-levelRank(b.level); }).slice(0,2);
    if(pu.length || pr.length){
      html += '<section aria-labelledby="h-featured" class="sportsec">'+sechead("h-featured","&#9733; Featured")+
        '<div class="grid cols2">'+pu.map(function(g){ return gameCard(g,false); }).concat(pr.map(function(g){ return gameCard(g,true); })).join("")+'</div></section>';
    }

    // Up next: the first few games across every team (featured ones are already shown above).
    const up = sportsGames.filter(function(g){ return sports.indexOf(g.sport)>=0 && !isResultGame(g,today) && levelFits(g) && pu.indexOf(g)<0; }).sort(byDateTime);
    const shown = up.slice(0, SPORTS_FIRST + sportsExtra);
    html += '<section class="sportsec" aria-labelledby="h-thisweek">'+sechead("h-thisweek", tr("Up next","Lo que sigue"));
    if(up.length){
      html += '<div class="grid cols2">'+shown.map(function(g){ return gameCard(g,false); }).join("")+'</div>';
      if(up.length>shown.length) html += moreBtn(up.length-shown.length);
    } else html += '<p class="note">No upcoming games are listed right now.</p>';
    html += '</section>';

    // Teams in season: one swipeable row; tap a team for its own schedule.
    html += '<section class="sportsec" aria-labelledby="h-inseason">'+sechead("h-inseason","Teams in season");
    html += '<div class="teamstrip scrollstrip">'+sports.map(function(sp){
      const next = sportsGames.filter(function(g){ return g.sport===sp && !isResultGame(g,today); }).sort(byDateLevel)[0];
      const nx = next ? (tr("Next ","Próximo ")+fmtDateShort(next.date)) : tr("No upcoming "+eventNoun(sp,true),"Sin "+eventNounEs(sp,true));
      return '<button type="button" class="teamtile" data-sportpick="'+clubEsc(sp)+'">'+
        '<span class="teamtile-name">'+clubEsc(sp)+'</span><span class="teamtile-next">'+nx+'</span></button>';
    }).join("")+'</div></section>';
  } else {
    // One sport: a header, then its schedule and results.
    const inFilter = function(g){ return g.sport===sportFilter && levelFits(g); };
    const upcoming = [], results = [];
    sportsGames.filter(inFilter).forEach(function(g){ if(isResultGame(g,today)) results.push(g); else upcoming.push(g); });
    upcoming.sort(byDateTime);
    results.sort(function(a,b){ return String(b.date).localeCompare(String(a.date)) || sportTimeMin(b.time)-sportTimeMin(a.time); });
    const levelsHere = [];
    sportsGames.forEach(function(g){ if(g.sport===sportFilter) levelParts(g.level).forEach(function(p){ if(levelsHere.indexOf(p)<0) levelsHere.push(p); }); });
    levelsHere.sort(function(a,b){ return levelRank(a)-levelRank(b); });
    const seasonName = sportSeason(sportFilter);
    const next = upcoming[0];
    html += '<section class="sporthero"><div class="sporthero-top"><h2>'+clubEsc(sportFilter)+'</h2></div>'+
      '<p class="sporthero-meta">'+(seasonName==="other" ? "" : tr(seasonName.charAt(0).toUpperCase()+seasonName.slice(1)+' season', 'Temporada de '+{fall:"otoño",winter:"invierno",spring:"primavera"}[seasonName]))+(levelsHere.length?((seasonName==="other"?"":" &middot; ")+levelsHere.map(clubEsc).join(", ")):'')+'</p>'+
      (next?('<p class="sporthero-next"><b>'+tr('Next '+eventNoun(sportFilter,false), (isMeetSport(sportFilter)?'Próxima ':'Próximo ')+eventNounEs(sportFilter,false))+':</b> '+fmtDateShort(next.date)+(next.time?(tr(' at ',' a las ')+clubEsc(next.time)):'')+' &middot; '+oppText(sportFilter, next.opponent, next.homeAway)+(next.location?(' &middot; '+clubEsc(next.location)):'')+'</p>'):'')+
      '<p class="sporthero-link"><a class="btn ghost" href="'+sportPage(sportFilter)+'" target="_blank" rel="noopener">Team page &amp; roster &rarr;</a> <button type="button" class="btn ghost" data-sportpick="all">'+tr("All sports","Todos los deportes")+'</button></p></section>';

    const nounP = eventNoun(sportFilter, true);
    const shown = upcoming.slice(0, SPORTS_FIRST + sportsExtra);
    html += '<section class="sportsec" aria-labelledby="h-upsp">'+sechead("h-upsp", "Upcoming "+nounP);
    if(upcoming.length){
      html += '<div class="grid cols2">'+shown.map(function(g){ return gameCard(g,false); }).join("")+'</div>';
      if(upcoming.length>shown.length) html += moreBtn(upcoming.length-shown.length);
    } else html += '<p class="note">'+tr('No upcoming '+nounP+' are listed right now.', 'Por ahora no hay '+eventNounEs(sportFilter,true)+' en el calendario.')+'</p>';
    html += '</section>';
    if(results.length){
      const rShown = sportsResultsAll ? results : results.slice(0,4);
      html += '<section class="sportsec" aria-labelledby="h-resp">'+sechead("h-resp","Recent results");
      html += '<div class="grid cols2">'+rShown.map(function(g){ return gameCard(g,true); }).join("")+'</div>';
      if(!sportsResultsAll && results.length>rShown.length) html += '<div class="moreline"><button type="button" class="btn ghost" id="sportsResultsAll">'+tr('Show all '+results.length+' results','Ver los '+results.length+' resultados')+'</button></div>';
      html += '</section>';
    }
  }
  keepFocus(body, function(){ body.innerHTML = html; });
}
ddInit("sportSelect", function(v){ sportFilter = v; sportLevel = "all"; sportsShowAll = false; sportsResultsAll = false; sportsExtra = 0; renderSports(); });
ddInit("levelSelect", function(v){ sportLevel = v; sportsShowAll = false; sportsResultsAll = false; sportsExtra = 0; renderSports(); });
document.getElementById("sportsBody").addEventListener("click", function(e){
  const pick = e.target.closest && e.target.closest("[data-sportpick]");
  if(pick){ sportFilter = pick.getAttribute("data-sportpick"); sportLevel = "all"; sportsShowAll = false; sportsResultsAll = false; sportsExtra = 0; renderSports(); window.scrollTo(0,0);
    const h = document.querySelector("#sportsBody .sporthero h2") || document.getElementById("h-thisweek"); if(h){ h.setAttribute("tabindex","-1"); h.focus({preventScroll:true}); } return; }
  if(e.target.closest("#sportsViewAll")){
    const sec = e.target.closest("section"), before = sec ? sec.querySelectorAll(".ticket").length : 0, secId = sec && sec.getAttribute("aria-labelledby");
    sportsExtra += 10; renderSports();
    const sec2 = secId && document.querySelector('#sportsBody section[aria-labelledby="'+secId+'"]');
    const first = sec2 && sec2.querySelectorAll(".ticket")[before];
    if(first) first.focus({preventScroll:true});
  }
  if(e.target.closest("#sportsResultsAll")){ sportsResultsAll = true; renderSports(); }
});

function todayKey(){
  const wd = nowPST().getDay(); // 0 Sun … 6 Sat, in Fremont's time zone
  if(wd===1) return "mon";
  if(wd===2||wd===4) return "a";
  if(wd===3||wd===5) return "b";
  return null;
}
function toMin(t){ // "8:30" → minutes since midnight; hours < 7 are PM (school runs 7:35am–3:50pm)
  let [h,m] = t.split(":").map(Number);
  if(h<7) h+=12;
  return h*60+m;
}
function nowMinPST(){ const n=nowPST(); return n.getHours()*60+n.getMinutes(); }
// Special-week text goes through the same EN→ES dictionary as the page.
function weekT(s){ return (typeof fhLang!=="undefined" && fhLang==="es" && typeof I18N_EN_ES!=="undefined" && I18N_EN_ES[s]) || s; }

/* --- render a table body of [name,start,end] rows (live-highlights now) --- */
function rowsHTML(rows, live){
  const nowMin=nowMinPST();
  return rows.map(r=>{
    const isLive = live && nowMin>=toMin(r[1]) && nowMin<toMin(r[2]);
    return "<tr"+(isLive?' class="live"':"")+"><td>"+periodName(r[0])+(isLive?' <span class="sr">'+tr("(happening now)","(en curso)")+'</span>':"")+
      '</td><td class="t">'+r[1]+'</td><td class="t">'+r[2]+"</td></tr>";
  }).join("");
}
/* --- render a full special week (all five days) --- */
function renderWeek(week){
  const host=document.getElementById("weekView");
  const note=document.getElementById("weekNote");
  note.textContent = (week.dates ? weekT(week.dates)+". " : "") + (week.note ? weekT(week.note) : "");
  host.innerHTML = week.days.map(day=>{
    const head='<div class="schedday-h"><b>'+weekT(day.d)+'</b><span>'+weekT(day.label)+'</span></div>';
    const body = (day.off || !day.rows)
      ? '<p class="schedday-off">'+tr("No school","Sin clases")+' · '+weekT(day.off||"")+'</p>'
      : '<div class="schedwrap"><table><caption class="sr">'+weekT(day.d)+' '+weekT(day.label)+'</caption>'+
        '<thead><tr><th scope="col">'+tr("Period","Periodo")+'</th><th scope="col">'+tr("Starts","Empieza")+'</th><th scope="col">'+tr("Ends","Termina")+'</th></tr></thead>'+
        '<tbody>'+rowsHTML(day.rows,false)+'</tbody></table></div>';
    return '<div class="schedday">'+head+body+'</div>';
  }).join("");
}
let pickedWeek = -1;
/* --- wire the special-week picker (opened by the "Special" day button) --- */
function initSchedule(){
  const sel=document.getElementById("weekPick");
  sel.innerHTML='<option value="">Pick a week…</option>'+
    SPECIAL_WEEKS.map((w,i)=>'<option value="'+i+'">'+w.name+'</option>').join("");
  sel.addEventListener("change",e=>{
    const v=e.target.value;
    if(v===""){ pickedWeek=-1; document.getElementById("weekView").innerHTML=""; document.getElementById("weekNote").textContent=""; return; }
    pickedWeek=+v; renderWeek(SPECIAL_WEEKS[+v]);
  });
}
function setSpecialMode(on){
  document.getElementById("schedNormal").hidden = on;
  document.getElementById("schedSpecial").hidden = !on;
  const sel=document.getElementById("weekPick");
  if(on && !sel.value){ sel.value="0"; pickedWeek=0; renderWeek(SPECIAL_WEEKS[0]); }
}
/* --- Schedule tab panes: bell schedule or the Schoology assignments list --- */
let schedPane = "bells";
function setSchedPane(p){
  schedPane = (p==="sgy") ? "sgy" : "bells";
  document.querySelectorAll(".panes button").forEach(b=>b.setAttribute("aria-pressed", b.dataset.pane===schedPane ? "true":"false"));
  document.getElementById("paneBells").hidden = schedPane!=="bells";
  document.getElementById("sgySched").hidden = schedPane!=="sgy";
}
document.querySelectorAll(".panes button").forEach(b=>b.addEventListener("click", ()=>setSchedPane(b.dataset.pane)));
document.addEventListener("click", e=>{ const t=e.target.closest && e.target.closest("[data-schedpane]"); if(t) setSchedPane(t.getAttribute("data-schedpane")); });

/* What applies today, in Fremont's time zone: null on a weekend; { noSchool, rows:[] } on
   a day with no classes (NO_CLASSES, or summer); else the bell schedule for the day,
   including the dated A/B swaps in SPECIAL_DAYS. */
function todaySchedule(){
  const iso = todayKeyPST(), k = SPECIAL_DAYS[iso] || todayKey();
  if(!k) return null;
  const off = noClassReason(iso);
  if(off) return { noSchool:tr(off[0], off[1]), off:off, rows:[], next:nextClassDay(iso) };
  const label = (SPECIAL_DAYS[iso] && (k==="a" || k==="b")) ? tr(k==="a"?"A day":"B day", k==="a"?"Día A":"Día B") : tr(SCHEDULES[k].label, SCHED_LABEL_ES[k]);
  return { label:label, rows:SCHEDULES[k].rows };
}

let pickedDay="auto";
function renderDay(day){
  const body=document.getElementById("schedBody");
  const rows=day.rows||[];
  const live = pickedDay==="auto";
  if(day.noSchool && !rows.length){
    const off = day.off || [day.noSchool, day.noSchool];
    body.innerHTML='<tr><td colspan="3">'+tr("Today is "+off[0]+", so there are no classes."+(day.next?" Classes start again "+longDayLabel(day.next)+".":""),
      "Hoy no hay clases ("+off[1]+")."+(day.next?" Las clases vuelven el "+longDayLabel(day.next):""))+
      ' '+tr("Pick a day above to see its bell schedule.","Elige un día arriba para ver su horario.")+'</td></tr>';
  } else if(!rows.length){
    body.innerHTML='<tr><td colspan="3">'+tr("No periods listed for this day.","No hay periodos para este día.")+'</td></tr>';
  } else {
    body.innerHTML=rowsHTML(rows, live);
  }
}
function renderToday(){
  const t=todaySchedule();
  if(t) renderDay(t);
  else document.getElementById("schedBody").innerHTML='<tr><td colspan="3">'+tr("No school today. It's the weekend.","Hoy no hay clases. Es fin de semana.")+'</td></tr>';
  document.querySelectorAll(".daypick button").forEach(b=>
    b.setAttribute("aria-pressed", b.dataset.day==="auto" ? "true":"false"));
}
document.querySelectorAll(".daypick button").forEach(b=>
  b.addEventListener("click", ()=>{
    setSpecialMode(b.dataset.day==="special");
    if(b.dataset.day==="auto"){ pickedDay="auto"; renderToday(); return; }
    if(b.dataset.day==="special"){
      pickedDay="special";
      document.querySelectorAll(".daypick button").forEach(x=>x.setAttribute("aria-pressed", x===b ? "true":"false"));
      return;
    }
    pickedDay=b.dataset.day;
    renderDay({rows:SCHEDULES[pickedDay].rows});
    document.querySelectorAll(".daypick button").forEach(x=>
      x.setAttribute("aria-pressed", x===b ? "true":"false"));
  }));

const RING = 2*Math.PI*66;
function tickClock(){
  const sched = todaySchedule();
  const nowP = document.getElementById("nowPeriod");
  const sub = document.getElementById("nowSub");
  const ringT = document.getElementById("ringTime");
  const ringL = document.getElementById("ringLabel");
  const prog = document.getElementById("ringProg");
  // An empty ring hides its progress cap (a round cap would leave a dot at the top).
  prog.style.opacity = (sched && sched.rows.length) ? "1" : "0";
  if(!sched){
    setText(nowP, tr("No school today","Hoy no hay clases"));
    setText(sub, tr("Enjoy the weekend, Firebird.","Disfruta el fin de semana, Firebird."));
    setText(ringT, "--"); setText(ringL, tr("rest up","descansa"));
    prog.style.strokeDashoffset = RING; return;
  }
  if(sched.noSchool && !sched.rows.length){
    setText(nowP, tr("No classes today","Hoy no hay clases"));
    setText(sub, sched.noSchool+"."+(sched.next ? tr(" Classes start again "+longDayLabel(sched.next)+"."," Las clases vuelven el "+longDayLabel(sched.next)) : ""));
    setText(ringT, "--"); setText(ringL, tr("day off","día libre"));
    prog.style.strokeDashoffset = RING; return;
  }
  const now = nowPST();
  const nowMin = now.getHours()*60 + now.getMinutes() + now.getSeconds()/60;
  // Staff-only blocks (B-day Collaboration) stay in the table but aren't a student's period.
  const rows = sched.rows.filter(function(r){ return !/staff only/i.test(r[0]); });
  let cur=null, next=null;
  for(const r of rows){
    const s=toMin(r[1]), e=toMin(r[2]);
    if(nowMin>=s && nowMin<e){ cur={r,s,e}; break; }
    if(nowMin<s && !next){ next={r,s}; }
  }
  if(cur){
    const left = cur.e - nowMin;
    const mins = Math.floor(left), secs = Math.min(59, Math.round((left-mins)*60));
    setText(nowP, periodName(cur.r[0]));
    setText(sub, tr("Ends at ","Termina a las ")+cur.r[2]+" · "+sched.label);
    ringT.textContent = mins+":"+String(secs).padStart(2,"0");
    setText(ringL, tr("left","restante"));
    prog.style.strokeDashoffset = RING * (1 - left/(cur.e-cur.s));
  } else if(next && next.s === toMin(rows[0][1])){
    // Before the first class: a countdown in the last 90 minutes, never "Passing".
    const until = next.s - nowMin;
    setText(nowP, tr("School hasn't started","Las clases no han empezado"));
    setText(sub, tr(periodName(rows[0][0])+" starts at "+rows[0][1], periodName(rows[0][0])+" empieza a las "+rows[0][1])+" · "+sched.label);
    if(until <= 90){
      ringT.textContent = Math.floor(until)+":"+String(Math.min(59,Math.round((until-Math.floor(until))*60))).padStart(2,"0");
      setText(ringL, tr("until class","para la clase"));
    } else { setText(ringT, "--"); setText(ringL, tr("soon","pronto")); }
    prog.style.strokeDashoffset = RING; prog.style.opacity = "0";
  } else if(next){
    const until = next.s - nowMin;
    setText(nowP, tr("Passing · up next ","Cambio de clase · sigue ")+periodName(next.r[0]));
    setText(sub, tr(periodName(next.r[0])+" starts at "+next.r[1], periodName(next.r[0])+" empieza a las "+next.r[1])+" · "+sched.label);
    ringT.textContent = Math.floor(until)+":"+String(Math.min(59,Math.round((until-Math.floor(until))*60))).padStart(2,"0");
    setText(ringL, tr("until next","para el siguiente"));
    prog.style.strokeDashoffset = RING*0.02;
  } else {
    const first=toMin(rows[0][1]);
    setText(nowP, nowMin < first ? tr("School hasn't started","Las clases no han empezado") : tr("School's out","Terminaron las clases"));
    setText(sub, sched.label);
    setText(ringT, "--"); setText(ringL, nowMin < first ? tr("soon","pronto") : tr("see you","hasta pronto"));
    prog.style.strokeDashoffset = RING; prog.style.opacity = "0";
  }
}

/* =====================================================
   Spirit Wear: open only with a backend and a current spirit day
===================================================== */
function spiritWearDays(){
  const t = todayKeyPST(), lo = isoAddDays(t, -2);
  return SPIRIT_DAYS.filter(function(d){ return d.date <= t && d.date >= lo; });
}
function renderSpiritWear(){
  const card = document.getElementById("spiritFormCard"), closed = document.getElementById("spiritClosed");
  if(!card || !closed) return;
  const days = CONFIG.apiUrl ? spiritWearDays() : [];
  const open = days.length > 0;
  if(card.hidden === open) card.hidden = !open;
  if(closed.hidden !== open) closed.hidden = open;
  const fold = document.getElementById("pointsFold");
  if(fold && fold.dataset.formOpen !== String(open)){ fold.dataset.formOpen = String(open); fold.open = !open; }
  if(!open) return;
  const sel = document.getElementById("spDay"), cur = sel.value;
  const html = '<option value="">'+tr("Which day is this for?","¿Para qué día es esto?")+'</option>'+
    days.map(function(d){ return '<option value="'+clubEsc(d.id)+'" data-date="'+clubEsc(d.date)+'">'+clubEsc(tr(d.en, d.es))+'</option>'; }).join("");
  if(sel.innerHTML !== html){ sel.innerHTML = html; sel.value = cur; }
}

/* =====================================================
   Spirit form (validation + duplicate guard)
===================================================== */
const submittedKeys = new Set(); // session duplicate guard: studentId + day
let fitPassed = false;           // gate: a passing fit check unlocks submit
function setBad(id, bad){
  const el = document.getElementById(id); el.closest(".field").classList.toggle("bad", bad);
  if(bad){ el.setAttribute("aria-invalid","true"); if(document.getElementById(id+"Err")) el.setAttribute("aria-describedby", id+"Err"); }
  else { el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby"); }
  return !bad;
}
document.getElementById("spiritForm").addEventListener("submit", e=>{
  e.preventDefault();
  if(!fitPassed){
    const h=document.getElementById("spSubmitHint"); if(h) h.hidden=false;
    const fb=document.getElementById("fitBtn"); if(fb) fb.focus();
    return;
  }
  const name = document.getElementById("spName");
  const grade = document.getElementById("spGrade");
  const sid = document.getElementById("spId");
  const day = document.getElementById("spDay");
  const photo = document.getElementById("spPhoto");
  let ok = true;
  ok = setBad("spName", name.value.trim().split(/\s+/).length < 2) && ok;
  ok = setBad("spGrade", !grade.value) && ok;
  ok = setBad("spId", !/^\d{5,7}$/.test(sid.value.trim())) && ok;
  ok = setBad("spDay", !day.value) && ok;
  ok = setBad("spPhoto", photo.files.length===0) && ok;
  const msg = document.getElementById("spiritOk");
  if(!ok){
    msg.classList.remove("show");
    const firstBad = document.querySelector("#spiritForm .field.bad input, #spiritForm .field.bad select");
    if(firstBad) firstBad.focus();
    return;
  }
  const key = sid.value.trim()+"|"+day.value;
  if(submittedKeys.has(key)){
    msg.textContent = "Already counted! You've submitted for that day. One dress-up point per day per Firebird.";
    msg.classList.add("show"); msg.focus();
    return;
  }
  submittedKeys.add(key);
  const btn = document.getElementById("spSubmit");
  btn.disabled = true; btn.textContent = "Sending…";
  (async ()=>{
    let text;
    try{
      const opt = day.options[day.selectedIndex];
      const res = await apiPost({ action:"spirit", name:name.value.trim(), grade:grade.value,
        sid:sid.value.trim(), day:day.value, date:(opt && opt.getAttribute("data-date"))||"" });
      // No backend means nothing was saved; the form is hidden then, so this is a safety net.
      if(!res) throw new Error("no backend");
      if(!res.ok && /already/i.test(res.error||"")) text = "Already counted! One dress-up point per day per Firebird.";
      else if(!res.ok) throw new Error(res.error);
      else text = "Sent! Spirit will verify your photo and post the point.";
    }catch(err){ text = "Hmm, that didn’t send. Check your connection and try again."; submittedKeys.delete(key); }
    btn.textContent = "Send it in · +1 pt";
    msg.textContent = text;
    msg.classList.add("show"); msg.focus();
    e.target.reset();
  })();
});

/* =====================================================
   Spirit Fit Check — on-device outfit vs. theme (vision.js)
===================================================== */
(function(){
  const photo = document.getElementById("spPhoto");
  const dayEl = document.getElementById("spDay");
  const gradeEl = document.getElementById("spGrade");
  const wrap = document.getElementById("fitCheck");
  const img  = document.getElementById("fitImg");
  const btn  = document.getElementById("fitBtn");
  const res  = document.getElementById("fitResult");
  const verdict = document.getElementById("fitVerdict");
  const title = document.getElementById("fitTitle");
  const sub   = document.getElementById("fitSub");
  const saw   = document.getElementById("fitSaw");
  const submitBtn = document.getElementById("spSubmit");
  const submitHint = document.getElementById("spSubmitHint");
  if(!photo || !btn || !window.SpiritVision) return;

  let objURL = null;
  const ICON = {
    yes:'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#14532D"/><path d="M7.5 12.5l3 3L16.5 9" stroke="#DCEFE1" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    no:'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#8F1106"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#FFE0DD" stroke-width="2.5" stroke-linecap="round"/></svg>'
  };
  function setFitPassed(v){
    fitPassed = !!v;
    if(submitBtn) submitBtn.disabled = !fitPassed;
    if(submitHint) submitHint.hidden = fitPassed;
  }
  setFitPassed(false);

  function clearResult(){ res.hidden = true; wrap.classList.remove("has-result"); setFitPassed(false); }

  photo.addEventListener("change", ()=>{
    const f = photo.files && photo.files[0];
    if(!f){ wrap.hidden = true; setFitPassed(false); return; }
    if(objURL) URL.revokeObjectURL(objURL);
    objURL = URL.createObjectURL(f);
    img.src = objURL;
    wrap.hidden = false;
    clearResult();
  });
  dayEl.addEventListener("change", clearResult);
  gradeEl.addEventListener("change", clearResult);

  btn.addEventListener("click", async ()=>{
    if(!(photo.files && photo.files[0])){ setBad("spPhoto", true); return; }
    if(!dayEl.value){ setBad("spDay", true); dayEl.focus(); return; }
    setBad("spDay", false); setBad("spPhoto", false);
    btn.disabled = true;
    const orig = btn.innerHTML;
    btn.textContent = "Reading your photo…";
    try{
      if(img.decode) { try{ await img.decode(); }catch(_){ } }
      const r = await window.SpiritVision.analyzeImage(img, {
        dayId: dayEl.value,
        grade: gradeEl.value,
        onStage: (m)=>{ btn.textContent = m; }
      });
      render(r);
    }catch(e){
      verdict.className = "fitverdict no";
      title.innerHTML = ICON.no + " Couldn't check this one";
      sub.textContent = "The photo couldn't be read. Try another shot, then check again.";
      saw.textContent = "";
      setFitPassed(false);
      res.hidden = false; wrap.classList.add("has-result");
    }finally{
      btn.disabled = false; btn.innerHTML = orig;
    }
  });

  function render(r){
    const lvl = r.band.level;
    verdict.className = "fitverdict " + lvl;
    title.innerHTML = (ICON[lvl]||"") + " " + r.band.title;
    sub.textContent = r.band.sub;
    const bits = (r.saw||[]).slice();
    if(r.engine !== "clip") bits.push("quick color check, vision model offline");
    saw.textContent = bits.length ? "(" + bits.join(" · ") + ")" : "";
    setFitPassed(r.pass);
    res.hidden = false;
    wrap.classList.add("has-result");
    res.focus && res.focus();
  }
})();

/* =====================================================
   Firebird Card · Fire Bucks · QR (student side)
===================================================== */
const cardState = { name:"", grade:"", sid:"" }; // in-memory only (no browser storage)

function countUp(el, target){
  const from = Number(el.textContent) || 0;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches || from===target){ el.textContent = target; return; }
  const t0 = performance.now(), dur = 650;
  (function step(t){
    const p = Math.min(1,(t-t0)/dur), e = 1-Math.pow(1-p,3);
    el.textContent = Math.round(from + (target-from)*e);
    if(p<1) requestAnimationFrame(step);
  })(t0);
}

function qrSVG(text, cell){
  const q = qrcode(0, "M");
  q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 0, scalable: true });
}
function giveLink(){
  const base = location.protocol.startsWith("http") ? location.href.split("#")[0] : "https://fremontasb.org/hub/";
  return base + "#give?sid=" + encodeURIComponent(cardState.sid) +
         "&g=" + encodeURIComponent(cardState.grade) +
         "&n=" + encodeURIComponent(cardState.name);
}

const DEMO_FEED = [
  { when:"Aug 28", amount:20, reason:"BTS Rally" },
  { when:"Aug 26", amount:5,  reason:"Spirit day fit" },
  { when:"Aug 25", amount:5,  reason:"Spirit day fit" }
];
function renderFeed(items){
  const ul = document.getElementById("bbFeed");
  if(!items || !items.length){ ul.innerHTML = '<li class="empty">Nothing yet. Go earn some!</li>'; return; }
  ul.innerHTML = items.map(t =>
    '<li><span class="bb-amt">+'+clubEsc(t.amount)+'</span><span class="bb-why">'+clubEsc(t.reason)+'</span><span class="bb-when">'+clubEsc(t.when)+'</span></li>'
  ).join("");
}

async function refreshCard(){
  const nameEl = document.getElementById("cardName");
  const gradeEl = document.getElementById("cardGrade");
  const qrBtn = document.getElementById("cardQR");
  nameEl.textContent = cardState.name;
  const gword = {9:"Freshman",10:"Sophomore",11:"Junior",12:"Senior"}[cardState.grade] || "";
  gradeEl.textContent = "Grade "+cardState.grade+(gword?" · "+gword:"")+" · #"+cardState.sid;
  qrBtn.innerHTML = qrSVG(giveLink(), 3);
  qrBtn.hidden = false;
  document.getElementById("cardHint").textContent = "Tap the QR on your card so a teacher can scan it and drop you Fire Bucks.";
  try{
    const res = await apiGet({ action:"balance", sid:cardState.sid });
    if(res && res.ok){ countUp(document.getElementById("bbBalance"), res.balance); renderFeed(res.recent); return; }
  }catch(e){ /* fall through to demo */ }
  countUp(document.getElementById("bbBalance"), 30);
  renderFeed(DEMO_FEED);
}

document.getElementById("cardSetup").addEventListener("submit", e=>{
  e.preventDefault();
  const name = document.getElementById("csName").value.trim();
  const grade = document.getElementById("csGrade").value;
  const sid = document.getElementById("csId").value.trim();
  if(name.split(/\s+/).length<2 || !grade || !/^\d{5,7}$/.test(sid)){
    document.getElementById("cardHint").textContent = "Full name, grade, and a 5–7 digit student ID make the card work.";
    return;
  }
  cardState.name = name; cardState.grade = grade; cardState.sid = sid;
  refreshCard();
});

document.getElementById("cardQR").addEventListener("click", ()=>{
  document.getElementById("qrBig").innerHTML = qrSVG(giveLink(), 8);
  document.getElementById("qrSub").textContent = cardState.name+" · have a teacher scan this with their camera.";
  document.getElementById("qrDialog").showModal();
});

/* =====================================================
   Give Fire Bucks (teacher side — opened by scanning a card QR)
===================================================== */
let giveTarget = { sid:"", name:"", grade:"" };
let giveAmt = 5;
function fillGive(p){
  giveTarget = { sid:(p.sid||"").trim(), name:p.n||"Student", grade:p.g||"" };
  document.getElementById("giveName").textContent = giveTarget.name;
  document.getElementById("giveMeta").textContent = giveTarget.sid
    ? "Grade "+(giveTarget.grade||"?")+" · #"+giveTarget.sid
    : "Scan a student’s card QR to fill this in";
  document.getElementById("giveAva").textContent = (giveTarget.name[0]||"F").toUpperCase();
  document.getElementById("giveOk").classList.remove("show");
}
document.querySelectorAll("#giveForm .amt").forEach(b=>
  b.addEventListener("click", ()=>{
    document.querySelectorAll("#giveForm .amt").forEach(x=>x.setAttribute("aria-pressed", x===b?"true":"false"));
    const custom = document.getElementById("giveCustom");
    if(b.dataset.amt==="custom"){ custom.hidden=false; custom.focus(); giveAmt=0; }
    else { custom.hidden=true; giveAmt=+b.dataset.amt; }
  }));
document.getElementById("giveForm").addEventListener("submit", async e=>{
  e.preventDefault();
  const pin = document.getElementById("givePin");
  const custom = document.getElementById("giveCustom");
  const amount = giveAmt || Math.round(+custom.value);
  const msg = document.getElementById("giveOk");
  if(!pin.value.trim()){ setBad("givePin", true); pin.focus(); return; }
  setBad("givePin", false);
  if(!(amount>=1 && amount<=50)){ custom.hidden=false; custom.focus(); return; }
  if(!giveTarget.sid){ msg.textContent="Scan a student’s QR first, then give the bucks."; msg.classList.add("show"); return; }
  const btn = document.getElementById("giveBtn");
  btn.disabled = true; btn.textContent = "Sending…";
  try{
    const res = await apiPost({ action:"grant", sid:giveTarget.sid, name:giveTarget.name,
      grade:giveTarget.grade, amount:amount, reason:document.getElementById("giveReason").value,
      pin:pin.value.trim() });
    if(res && !res.ok) throw new Error(res.error||"grant failed");
    msg.textContent = res
      ? "Done! "+giveTarget.name.split(" ")[0]+" now has "+res.balance+" Fire Bucks."
      : "Done! +"+amount+" Fire Bucks for "+giveTarget.name.split(" ")[0]+". (Demo mode. Deploy the backend and set CONFIG.apiUrl to make grants real.)";
    msg.classList.add("show"); msg.focus();
    pin.value="";
  }catch(err){
    msg.textContent = /PIN/i.test(err.message) ? "That PIN isn’t right. Ask ASB for the staff PIN." : "Couldn’t send that grant: "+err.message;
    msg.classList.add("show"); msg.focus();
  }finally{
    btn.disabled=false; btn.textContent="Give Fire Bucks";
  }
});

/* Feedback form — posts name/email/message to the website's /api/contact, the same
   endpoint as fremontasb.org/contact, so every message lands in the private Contact tab
   of the Events sheet. A failure keeps the typed message and asks to try again. */
const CONTACT_API = "https://www.fremontasb.org/api/contact";
const FB_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var fbOpenedAt = Date.now(); // the API drops forms sent within 2 s of opening (bots)
/* More: the feedback form is always on the page; About opens in place from the links. */
(function(){
  var pairs = [["aboutOpen","aboutPanel"]];
  pairs.forEach(function(p){
    var btn = document.getElementById(p[0]); if(!btn) return;
    btn.addEventListener("click", function(){
      var open = btn.getAttribute("aria-expanded")!=="true";
      pairs.forEach(function(q){ var b=document.getElementById(q[0]), el=document.getElementById(q[1]); if(b&&el){ var on = (q===p) && open; b.setAttribute("aria-expanded", String(on)); el.hidden = !on; } });
      if(open){
        var panel = document.getElementById(p[1]);
        panel.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block:"nearest"});
      }
    });
  });
})();
document.getElementById("fbForm").addEventListener("focusin", function(){ if(!fbOpenedAt) fbOpenedAt=Date.now(); });
document.getElementById("fbForm").addEventListener("submit", function(e){
  e.preventDefault();
  const nameEl=document.getElementById("fbName"), emailEl=document.getElementById("fbEmail"), msgEl=document.getElementById("fbMsg");
  const name=nameEl.value.trim(), email=emailEl.value.trim(), msg=msgEl.value.trim();
  const emailOk=FB_EMAIL.test(email);
  let bad=false;
  if(!name){ setBad("fbName",true); bad=true; } else setBad("fbName",false);
  if(!emailOk){ setBad("fbEmail",true); bad=true; } else setBad("fbEmail",false);
  if(!msg){ setBad("fbMsg",true); bad=true; } else setBad("fbMsg",false);
  if(bad){ (!name?nameEl:(!emailOk?emailEl:msgEl)).focus(); return; }
  const btn=e.target.querySelector('button[type="submit"]');
  const ok=document.getElementById("fbOk");
  [nameEl,emailEl,msgEl].forEach(function(x){ x.readOnly=true; }); // what is typed now would be cleared with the form
  if(btn){ btn.disabled=true; btn.textContent=tr("Sending…","Enviando…"); }
  ok.classList.remove("show","retry");
  const ctrl = typeof AbortController!=="undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 50000) : null;
  function done(sent, why){
    if(timer) clearTimeout(timer);
    [nameEl,emailEl,msgEl].forEach(function(x){ x.readOnly=false; });
    if(btn){ btn.disabled=false; btn.textContent="Send to ASB"; } // the i18n observer swaps in Spanish
    if(sent){
      e.target.reset(); fbOpenedAt=0;
      ok.textContent=tr("Thanks! Your message is on its way to ASB, and they'll reply to your school email.","¡Gracias! Tu mensaje va en camino a ASB y te responderán a tu correo escolar.");
    } else {
      ok.classList.add("retry");
      ok.textContent = why==="rate"
        ? tr("You've sent a few messages already. Please wait a little while before sending another.","Ya enviaste varios mensajes. Espera un rato antes de enviar otro.")
        : why==="invalid"
        ? tr("Please check your name, email and message, then try again.","Revisa tu nombre, correo y mensaje, y vuelve a intentarlo.")
        : tr("That didn't send. Your message is still here, so check your connection and try again.","No se pudo enviar. Tu mensaje sigue aquí, así que revisa tu conexión e inténtalo de nuevo.");
    }
    ok.classList.add("show"); ok.focus();
  }
  // text/plain keeps this a simple request (no CORS preflight); the API parses the JSON body.
  fetch(CONTACT_API, { method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
      body: JSON.stringify({ name:name, email:email, message:msg, website:"", elapsed: Date.now()-(fbOpenedAt||Date.now()) }),
      signal: ctrl ? ctrl.signal : undefined })
    .then(function(r){ return r.json().catch(function(){ return {}; }); })
    .then(function(d){ done(d && d.ok===true, d && d.error); }, function(){ done(false); });
});
["fbName","fbEmail","fbMsg"].forEach(function(id){ document.getElementById(id).addEventListener("input", function(e){
  const v=e.target.value.trim();
  if(v && (id!=="fbEmail" || FB_EMAIL.test(v))) setBad(id,false);
}); });

/* =====================================================
   Clubs — search + filter
===================================================== */
let clubCat = "all";
var CLUB_PREVIEW = 8;      // clubs shown before "Show all"
var clubsExpanded = false; // toggled by the Show all button
function clubEsc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(m){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[m];});}
function clubCap(s){s=String(s||"");return s?s[0].toUpperCase()+s.slice(1):"";}
function clubMeetingLine(c){
  const dt=[c.day,c.time].filter(Boolean).map(clubEsc);
  let where="";
  if(c.room){ const r=String(c.room).trim(); where = /^\d+$/.test(r) ? "Rm "+clubEsc(r) : clubEsc(r); }
  return dt.concat(where?[where]:[]).join(" &middot; ");
}
/* ---- Clubs directory: search + A-Z sections + jump bar + expandable cards ---- */
function clubT(en, es){ return (typeof fhLang!=="undefined" && fhLang==="es") ? es : en; }
var CLUB_CATS = ['STEM','Arts & Media','Culture & Language','Service & Advocacy','Academics & Business','Sports & Games','Special Interest'];
var CLUB_CAT_SET = {}; CLUB_CATS.forEach(function(c){ CLUB_CAT_SET[c]=1; });
var CLUB_CAT_ES = {'STEM':'STEM','Arts & Media':'Arte y medios','Culture & Language':'Cultura e idiomas','Service & Advocacy':'Servicio y causas','Academics & Business':'Académico y negocios','Sports & Games':'Deportes y juegos','Special Interest':'Interés especial'};
function clubCatLabel(cat){ return clubT(cat, CLUB_CAT_ES[cat]||cat); }
var CLUB_CAT_RULES = [
  ['STEM', /\b(stem|science|scientific|physics|astro|astronom|robot|engineer|coding|code|computer|cs|technolog|tech|math|biolog|chem|medic|aerospace|aviation|uav|rocket|data|ai|neuro|research|cyber|hack)\b/i],
  ['Arts & Media', /\b(art|paint|draw|anim|music|band|orchestra|choir|sing|dance|film|movie|photo|media|design|creativ|drama|theat|writ|poetry|journal|craft|fashion|sculpt)\b/i],
  ['Culture & Language', /\b(cultur|language|chinese|mandarin|spanish|french|korean|japanese|hindi|indian|desi|asian|latin|hispanic|black|african|muslim|islam|jewish|christ|hindu|faith|religio|heritage|bsu|international|diversity)\b/i],
  ['Service & Advocacy', /\b(service|volunteer|communit|charit|advoca|awareness|mental health|environment|green|sustain|equit|justice|change|outreach|red cross|key club|interact|unicef|kindness|donat|fundrais|nonprofit|activis)\b/i],
  ['Academics & Business', /\b(business|entrepreneur|fbla|deca|debate|speech|model un|mun|scholar|academ|finance|econ|invest|law|mock trial|honor societ|csf|nhs|quiz|decathlon|olympiad|competition|spelling)\b/i],
  ['Sports & Games', /\b(sport|basketball|soccer|tennis|volleyball|badminton|cricket|chess|game|gaming|esport|ping pong|table tennis|fitness|yoga|climb|martial|karate|spikeball|frisbee|dodgeball|pickleball|weightlift)\b/i]
];
function guessClubCategory(name, purpose){
  var t = String(name||"")+" "+String(purpose||"");
  for(var i=0;i<CLUB_CAT_RULES.length;i++){ if(CLUB_CAT_RULES[i][1].test(t)) return CLUB_CAT_RULES[i][0]; }
  return 'Special Interest';
}
function clubCatOf(c){ return (c.category && CLUB_CAT_SET[c.category]) ? c.category : guessClubCategory(c.name, c.purpose||c.other||c.desc); }
var clubsReady = false;
const CLUBS_CACHE_KEY = "fh_clubs_v1";
try{
  const c = JSON.parse(localStorage.getItem(CLUBS_CACHE_KEY)||"null");
  if(c && Array.isArray(c.clubs)) c.clubs = c.clubs.filter(function(x){ return x && typeof x.name==="string" && x.name; });
  if(c && Array.isArray(c.clubs) && c.clubs.length){ CLUBS = c.clubs; clubsReady = true; }
}catch(e){}
function saveClubsCache(){ try{ localStorage.setItem(CLUBS_CACHE_KEY, JSON.stringify({ t:Date.now(), clubs:CLUBS })); }catch(e){} }
var CLUB_SKELETON = '<div class="clubrow skel" aria-hidden="true"><span class="skl w60" style="height:15px"></span><span class="skl w80"></span></div>'.repeat(8);
var CLUB_ICON = {
  meet:'<svg class="ci" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v3M17 2v3M3.5 8.5h17M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5V19A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V6A1.5 1.5 0 0 1 5 4.5Z"/></svg>',
  adv:'<svg class="ci" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.4"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/></svg>',
  led:'<svg class="ci" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8.5" r="2.7"/><circle cx="16" cy="8.5" r="2.7"/><path d="M2.8 19.5a5.2 5.2 0 0 1 10.4 0M13.2 19.5a5.2 5.2 0 0 1 8-2.6"/></svg>',
  mail:'<svg class="ci" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1.6"/><path d="m3.6 6.6 8.4 6 8.4-6"/></svg>'
};
var CLUB_CLAMP = 150; // purpose length above which we clamp + offer "Read more"
function clubLetter(name){ var ch=String(name||"").trim().charAt(0).toUpperCase(); return /[A-Z]/.test(ch)?ch:"#"; }
var clubOpen = {}; // club name -> expanded
function clubCardHtml(c){
  var meet = c.meetingInfo ? clubEsc(c.meetingInfo) : clubMeetingLine(c);
  var advisor = c.teacherAdvisor || c.advisor || "";
  var leaders = c.studentAdvisors || "";
  var emails = Array.isArray(c.emails) ? c.emails.slice() : [];
  if(!emails.length){ var ct=String(c.contact||"").trim(); if(/@/.test(ct)&&ct[0]!=="@") emails=[ct]; }
  var desc = String(c.purpose||c.desc||"").trim();
  var cat = c._cat || clubCatOf(c);
  var open = !!clubOpen[c.name];
  var id = "club-"+String(c.name).toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,40);
  var meta = meet
    ? '<p class="cmeta">'+CLUB_ICON.meet+'<span>'+meet+'</span></p>'
    : '<p class="cmeta soon">'+CLUB_ICON.meet+'<span>'+clubT("Meeting info coming soon","Horario próximamente")+'</span></p>';
  if(advisor) meta += '<p class="cmeta">'+CLUB_ICON.adv+'<span><b>'+clubT("Advisor:","Asesor:")+'</b> '+clubEsc(advisor)+'</span></p>';
  if(leaders) meta += '<p class="cmeta">'+CLUB_ICON.led+'<span><b>'+clubT("Led by:","Liderado por:")+'</b> '+clubEsc(leaders)+'</span></p>';
  var mailBtn = emails.length
    ? '<a class="cbtn gold" href="https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(emails.join(","))+'" target="_blank" rel="noopener">'+CLUB_ICON.mail+'<span>'+clubT("Email the club","Escribe al club")+'</span></a>'
    : "";
  var sub = clubEsc(clubCatLabel(cat)) + (desc ? " &middot; "+clubEsc(desc) : "");
  return '<article class="clubrow club'+(open?' open':'')+'" data-club="'+clubEsc(c.name)+'">'+
    '<h3 class="clubrow-h"><button type="button" class="clubrow-head" aria-expanded="'+open+'" aria-controls="'+id+'">'+
      '<span class="clubrow-title"><span class="clubrow-name">'+clubEsc(c.name)+'</span><span class="clubrow-sub">'+sub+'</span></span>'+
      '<svg class="clubrow-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'+
    '</button></h3>'+
    '<div class="clubrow-body" id="'+id+'"'+(open?'':' hidden')+'>'+
      (desc ? '<p class="cdesc">'+clubEsc(desc)+'</p>' : '')+
      '<div class="cmetas">'+meta+'</div>'+
      (mailBtn ? '<div class="cactions">'+mailBtn+'</div>' : '')+
    '</div>'+
  '</article>';
}
function renderClubs(){
  var grid = document.getElementById("clubGrid");
  if(!grid) return;
  if(!clubsReady){
    grid.innerHTML = CLUB_SKELETON;
    var ce0 = document.getElementById("clubCount"); if(ce0) ce0.textContent = clubT("Loading clubs…","Cargando clubes…");
    var ee0 = document.getElementById("clubEmpty"); if(ee0) ee0.hidden = true;
    return;
  }
  var catSel = document.getElementById("clubCat");
  var countEl = document.getElementById("clubCount");
  var all = CLUBS.filter(function(c){ return c && c.name && !c.disbanded; });
  all.forEach(function(c){ c._cat = clubCatOf(c); });
  var total = all.length;
  if(!total){
    // Nothing loaded and nothing saved: a calm note, never an error banner or sample clubs.
    grid.innerHTML = '<p class="note">'+clubT("The clubs list will show here soon. Until then, the full official clubs list is under Contact & links below.","La lista de clubes aparecerá aquí pronto. Mientras tanto, la lista oficial completa está en Contacto y enlaces, más abajo.")+'</p>';
    if(countEl) countEl.textContent = "";
    var ch0 = document.getElementById("clubChips"); if(ch0) ch0.innerHTML = "";
    var mw0 = document.getElementById("clubMoreWrap"); if(mw0) mw0.hidden = true;
    var em0 = document.getElementById("clubEmpty"); if(em0) em0.hidden = true;
    return;
  }
  // Dropdown reflects the categories actually present, in the fixed order.
  var present = CLUB_CATS.filter(function(cat){ return all.some(function(c){ return c._cat===cat; }); });
  if(clubCat!=="all" && present.indexOf(clubCat)<0) clubCat="all";
  var chipsEl = document.getElementById("clubChips");
  if(chipsEl){
    keepFocus(chipsEl, function(){ chipsEl.innerHTML = '<button type="button" data-cat="all" aria-pressed="'+(clubCat==="all")+'">'+clubEsc(clubT("All","Todos"))+'</button>' +
      present.map(function(cat){ return '<button type="button" data-cat="'+clubEsc(cat)+'" aria-pressed="'+(clubCat===cat)+'">'+clubEsc(clubCatLabel(cat))+'</button>'; }).join(""); });
  }
  var searchEl = document.getElementById("clubSearch");
  var q = (searchEl ? searchEl.value : "").trim().replace(/\s+/g," ").toLowerCase();
  var list = all.filter(function(c){
    if(clubCat!=="all" && c._cat!==clubCat) return false;
    if(!q) return true;
    var hay = [c.name, c.purpose||c.desc, c.studentAdvisors, c.teacherAdvisor||c.advisor, c.meetingInfo].join(" ").replace(/\s+/g," ").toLowerCase();
    return hay.indexOf(q) >= 0;
  }).sort(function(a,b){ return String(a.name||"").localeCompare(String(b.name||"")); });

  var browsing = !q && clubCat==="all";        // default landing view (no search, no category)
  var previewing = browsing && !clubsExpanded;
  var shown = previewing ? list.slice(0, CLUB_PREVIEW) : list;

  if(countEl){
    var filtered = q || clubCat!=="all";
    countEl.textContent = filtered
      ? (clubT("Showing","Mostrando")+" "+list.length+" "+clubT("of","de")+" "+total+" "+clubT("clubs","clubes"))
      : (total+" "+clubT("clubs","clubes"));
  }

  grid.innerHTML = shown.map(clubCardHtml).join("");
  grid.classList.remove("ready");

  var moreWrap = document.getElementById("clubMoreWrap");
  var moreBtn = document.getElementById("clubShowAll");
  if(moreWrap && moreBtn){
    if(browsing && list.length > CLUB_PREVIEW){
      moreWrap.hidden = false;
      moreBtn.textContent = clubsExpanded
        ? clubT("Show fewer","Ver menos")
        : (clubT("Show all","Ver los")+" "+list.length+" "+clubT("clubs","clubes"));
      moreBtn.setAttribute("aria-expanded", String(clubsExpanded));
    } else { moreWrap.hidden = true; }
  }

  var empty = document.getElementById("clubEmpty");
  if(empty) empty.hidden = list.length > 0;
}
let clubsOk = false, clubsTries = 0, clubsTimer = null;
// Like fetch, but gives up after ms, so a request that hangs never leaves "Loading clubs…" up.
async function fetchFor(url, ms){
  const ctrl = typeof AbortController!=="undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, ms) : null;
  try{
    const res = await fetch(url, ctrl ? { signal:ctrl.signal } : undefined);
    if(!res.ok) throw new Error("HTTP "+res.status);
    return await res.text();
  } finally { if(timer) clearTimeout(timer); }
}
// The list arrived: fill an open quiz that was waiting for it.
function clubsArrived(){
  clubsOk = true; clubsTries = 0; clearTimeout(clubsTimer); renderClubs();
  if(document.getElementById("quizWaiting")) renderQuizResults(0);
}
async function syncClubs(){
  // Primary: the website API (Gemini-cleaned + categorized), fetched through its CDN cache so
  // it loads instantly. NOTE: no per-request "?_cb" buster — that forced a cache MISS every
  // time, so every open re-ran the slow LLM pipeline and the seed list lingered on screen.
  // Fallback: raw gviz sheet. Else: the last good copy on this device. Either way we end clubs-ready.
  try{
    const data=JSON.parse(await fetchFor(CLUBS_API, 12000));
    const list=(data.clubs||[]).filter(function(c){ return c && c.name && !c.disbanded; });
    if(list.length){ CLUBS=list; clubsReady=true; saveClubsCache(); clubsArrived(); return; }
  }catch(e){ /* fall through to gviz */ }
  if(CLUB_SHEET){
    try{
      const text=await fetchFor(CLUB_SHEET, 12000);
      if(text){
        const rows=parseSheetRows(text);
        if(rows.length>=2){
          const head=rows[0].map(function(h){return String(h).trim().toLowerCase();});
          const gi=function(n){return head.indexOf(n);};
          const col=function(r,names){ for(var k=0;k<names.length;k++){ var i=gi(names[k]); if(i>=0) return String(r[i]||"").trim(); } return ""; };
          const EMAIL_RE=/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
          const list=[];
          for(let i=1;i<rows.length;i++){ const r=rows[i]; const name=col(r,["club","name","club name"]); if(!name||/disband/i.test(name)) continue;
            const emailsRaw=col(r,["email list: student advisor emails","email list","emails","email"]);
            list.push({
              name:name,
              purpose:col(r,["club purpose","purpose","description","desc"]),
              teacherAdvisor:col(r,["teacher advisor","advisor"]),
              studentAdvisors:col(r,["student advisors","student advisor"]),
              meetingInfo:col(r,["meeting location & times","meeting location and times","meeting"]),
              emails:(emailsRaw.match(EMAIL_RE)||[])
            });
          }
          if(list.length){ CLUBS=list; clubsReady=true; saveClubsCache(); clubsArrived(); return; }
        }
      }
    }catch(e){ /* offline or blocked: keep the last good list, if any */ }
  }
  // Nothing new came: try again quietly at 5, 20 and 60 s, then with the 2-minute refresh.
  const wait = [5000, 20000, 60000][clubsTries++];
  clearTimeout(clubsTimer); if(wait) clubsTimer = setTimeout(syncClubs, wait);
  clubsReady=true; renderClubs(); // replace the skeleton with whatever we have (gviz, saved copy, or a calm note)
}

// Morning announcements, pulled from the website's parsed + Gemini-cleaned feed.
// The feed returns every parsed item; we reveal each only after its 8:30 AM Wed/Fri
// morning (same rule as the website), group by day, and show newest first.
// The raw feed is kept so the 8:30 filter can re-run every minute: an app left open (the
// normal case for an installed app) reveals Wednesday's and Friday's items on time.
let annAll = null, annShownKey = "";
// The last good feed, so a visit where it can't load still shows announcements.
const ANN_CACHE_KEY = "fh_announcements_v1";
try{
  const c = JSON.parse(localStorage.getItem(ANN_CACHE_KEY)||"null");
  if(c && Array.isArray(c.list)){ const l = c.list.filter(function(a){ return a && typeof a==="object"; }); if(l.length) annAll = l; }
}catch(e){}
async function syncAnnouncements(){
  try{
    const res=await fetch(ANN_API); // CDN-cached by the site (s-maxage=300); never add a cache-buster
    if(!res.ok) throw new Error("HTTP "+res.status);
    const data=await res.json();
    const all=Array.isArray(data.announcements)?data.announcements:[];
    if(all.length){ annAll = all; try{ localStorage.setItem(ANN_CACHE_KEY, JSON.stringify({ t:Date.now(), list:all })); }catch(e){} applyAnnouncements(); }
  }catch(e){ /* offline or blocked: keep what's on screen */ }
}
function applyAnnouncements(){
  if(!annAll) return;
  const now=nowPST();
  const shown=annAll.filter(function(a){
    const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(a.date||"").trim()); if(!m) return false;
    return new Date(+m[1],+m[2]-1,+m[3],8,30,0,0) <= now;
  });
  const key = JSON.stringify(shown);
  if(key === annShownKey) return; // nothing new to reveal: leave the card alone
  annShownKey = key;
  const byDate=new Map();
  shown.forEach(function(a){ if(!byDate.has(a.date)) byDate.set(a.date,[]); byDate.get(a.date).push(a); });
  const days=[...byDate.keys()].sort().reverse().map(function(date){
    const items=byDate.get(date);
    return { date:date,
      bullets:items.map(function(a){ return a.title||a.text||""; }).filter(Boolean),
      full:items.map(function(a){ return a.text||""; }).filter(Boolean).join("\n\n") };
  });
  if(days.length){ FTV_FEED.length=0; days.forEach(function(d){ FTV_FEED.push(d); }); renderFTV(); }
}
// Starting a search looks through every club; a category picked after that narrows it.
let clubQ = "";
document.getElementById("clubSearch").addEventListener("input", function(e){
  const q = e.target.value.trim();
  if(q && !clubQ) clubCat = "all";
  clubQ = q; renderClubs();
});
(function(){
  var grid = document.getElementById("clubGrid");
  var moreBtn0 = document.getElementById("clubShowAll");
  if(grid) grid.addEventListener("click", function(e){
    var h = e.target.closest ? e.target.closest(".clubrow-head") : null; if(!h) return;
    var row = h.closest(".clubrow"), body = row.querySelector(".clubrow-body"); // the button sits inside an h3
    var open = h.getAttribute("aria-expanded")!=="true";
    h.setAttribute("aria-expanded", String(open)); row.classList.toggle("open", open); body.hidden = !open;
    clubOpen[row.getAttribute("data-club")] = open;
  });
  if(moreBtn0) moreBtn0.addEventListener("click", function(){ clubsExpanded = !clubsExpanded; renderClubs(); });
  var az = document.getElementById("azbar");
  if(az) az.addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-az]") : null; if(!b) return;
    var t = document.getElementById("az-"+b.getAttribute("data-az"));
    if(t) t.scrollIntoView({behavior:"smooth", block:"start"});
  });
  var chipsEl = document.getElementById("clubChips");
  if(chipsEl) chipsEl.addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-cat]") : null; if(!b) return;
    clubCat = b.getAttribute("data-cat"); clubsExpanded = false; renderClubs();
  });
  var clr = document.getElementById("clubClear"), s = document.getElementById("clubSearch");
  if(clr && s){
    s.addEventListener("input", function(){ clr.hidden = !s.value; });
    clr.addEventListener("click", function(){ s.value=""; clubQ=""; clr.hidden=true; s.focus(); renderClubs(); });
  }
})();
document.querySelectorAll("[data-cat]").forEach(b=>
  b.addEventListener("click", ()=>{
    clubCat = b.dataset.cat;
    document.querySelectorAll("[data-cat]").forEach(x=>x.setAttribute("aria-pressed", x===b ? "true":"false"));
    renderClubs();
  }));

/* Club key dates: past rows dim, the next one is marked and named in the fold's summary. */
function renderClubDates(){
  var rows = document.querySelectorAll("#clubDates .drow"), meta = document.getElementById("clubNextDate");
  if(!rows.length) return;
  var today = todayKeyPST(), next = null;
  // The monthly check-in is due on the last day of every month, September to May.
  var ck = document.getElementById("clubCheckin");
  if(ck){
    var p = today.split("-"), last = new Date(+p[0], +p[1], 0).getDate(), inYear = +p[1]>=10 || +p[1]<=5, iso = p[0]+"-"+p[1]+"-"+("0"+last).slice(-2);
    ck.hidden = !inYear;
    ck.setAttribute("data-from", iso); ck.setAttribute("data-to", inYear ? iso : "0000");
    setText(ck.querySelector(".dstamp b"), tr(SP_MO[+p[1]-1], MO_ES[+p[1]-1])); setText(ck.querySelector(".dstamp span"), String(last));
    var before = [].slice.call(rows).filter(function(r){ return r!==ck && r.getAttribute("data-from") > iso; })[0];
    if(ck.nextElementSibling!==(before||null)) ck.parentNode.insertBefore(ck, before||null);
    rows = document.querySelectorAll("#clubDates .drow:not([hidden])");
  }
  var form = document.getElementById("fairForm"); if(form) form.hidden = today > "2026-10-25"; // sign-ups closed
  rows.forEach(function(r){
    var past = (r.getAttribute("data-to")||"") < today;
    r.classList.toggle("past", past);
    r.classList.remove("next");
    if(!past && !next) next = r;
  });
  if(next) next.classList.add("next");
  if(meta){
    if(!next){ meta.textContent = ""; return; }
    var t = next.querySelector(".dtxt b"), st = next.querySelector(".dstamp");
    var mo = st.querySelector("b"), dd = st.querySelector("span");
    var moTxt = mo ? (fhLang==="es" && I18N_EN_ES[mo.textContent] ? I18N_EN_ES[mo.textContent] : mo.textContent) : "";
    var when = fhLang==="es" ? ((dd ? dd.textContent+" " : "")+moTxt) : (moTxt+(dd ? " "+dd.textContent : ""));
    meta.textContent = t ? (tr("Next: ","Próximo: ")+when+" · "+(fhLang==="es" && I18N_EN_ES[t.textContent] ? I18N_EN_ES[t.textContent] : t.textContent)) : "";
  }
}
(function(){
  var f = document.getElementById("clubSlidesFold");
  if(f) f.addEventListener("toggle", function(){
    var fr = f.querySelector("iframe[data-src]");
    if(f.open && fr && !fr.src){ fr.src = fr.getAttribute("data-src"); }
  });
})();

/* Club filter controls + "Find your club" matcher quiz (#4) */

/* Questions, club tags and scoring live in club-match.js (window.ClubMatch), shared with the
   test harness in club-quiz/. Every question works the same way: tap answers (they turn gold),
   then Next. Back returns to the last question with its answers kept. The header (progress +
   close) stays put, and each question slides in from the side it came from. The "Which
   communities?" step shows only when "Culture, language and faith" is picked. Results show a
   fit label (no percent, see club-quiz/README.md) and one line on why each club matched. */
let quizStep=0, quizAns={}, quizSwapAt=0;
function quizDialog(){ return document.getElementById("matchDialog"); }
function closeQuiz(){ const d=quizDialog(); if(d && d.open) d.close(); }
function quizQs(){ return (window.ClubMatch ? ClubMatch.QS : []).filter(function(Q){ return !Q.when || Q.when(quizAns); }); }
function qT(pair){ return tr(pair[0], pair[1]); }
function openMatch(){
  if(!window.ClubMatch) return;
  quizStep=0; quizAns={};
  const body=document.getElementById("quizBody"); if(!body) return;
  body.innerHTML='<div class="quizhead"><span class="quizprog" aria-hidden="true"><span style="width:0%"></span></span><button type="button" class="quizx" id="quizClose" aria-label="'+tr("Close","Cerrar")+'">&times;</button></div><div class="quizpane" id="quizPane"></div>';
  body.querySelector("#quizClose").onclick=closeQuiz;
  // The second tap of a double tap on Next lands on the new question; don't let it press anything there.
  const qp=body.querySelector("#quizPane"), opened=Date.now(); quizSwapAt=0;
  qp.addEventListener("click", function(e){
    if(e.detail && Math.abs(Date.now()-(quizSwapAt||opened)) < 350){ e.stopPropagation(); e.preventDefault(); }
  }, true);
  renderQuizStep(0);
  const d=quizDialog(); if(d && !d.open) d.showModal();
}
function quizProgress(pct){ const bar=document.querySelector("#quizBody .quizprog span"); if(bar) requestAnimationFrame(function(){ bar.style.width=pct+"%"; }); }
function quizSwap(html, dir){
  const pane=document.getElementById("quizPane"); if(!pane) return null;
  dialogTouched(quizDialog()); quizSwapAt=Date.now();
  pane.className="quizpane"+(dir? " from-"+dir : "");
  pane.innerHTML=html;
  void pane.offsetWidth; // restart the slide animation on every step
  pane.classList.add("in");
  return pane;
}
function quizFocusTitle(){ const h=document.getElementById("quizTitle"); if(h){ h.setAttribute("tabindex","-1"); h.focus({preventScroll:true}); } }
function renderQuizStep(dir){
  const QS=quizQs(), Q=QS[quizStep], sel=quizAns[Q.id]||(quizAns[Q.id]=[]), last=quizStep===QS.length-1;
  quizProgress(Math.round(quizStep/QS.length*100));
  const full=function(){ return Q.max && sel.length>=Q.max; };
  const pane=quizSwap(
    '<p class="quizstepn">'+tr('Question '+(quizStep+1)+' of '+QS.length,'Pregunta '+(quizStep+1)+' de '+QS.length)+'</p>'+
    '<h2 id="quizTitle" class="quizq">'+clubEsc(qT(Q.q))+'</h2>'+
    '<p class="quizhint">'+clubEsc(qT(Q.hint))+'</p>'+
    '<div class="quizopts'+(Q.grid?' grid':'')+'" role="group" aria-labelledby="quizTitle">'+Q.opts.map(function(o){ const on=sel.indexOf(o.k)>=0; return '<button type="button" class="quizopt'+(on?' on':'')+'" data-k="'+o.k+'" aria-pressed="'+on+'">'+clubEsc(qT(o.t))+'</button>'; }).join("")+'</div>'+
    '<div class="quiznav">'+(quizStep>0?'<button type="button" class="btn ghost" id="quizBack">'+tr("Back","Atrás")+'</button>':'')+
    '<button type="button" class="btn primary" id="quizNext"'+(sel.length?'':' disabled')+'>'+(last?tr("See my matches","Ver mis clubes"):tr("Next","Siguiente"))+'</button></div>', dir);
  if(!pane) return;
  const nx=pane.querySelector("#quizNext");
  const paint=function(){
    pane.querySelectorAll(".quizopt").forEach(function(b){ const on=sel.indexOf(b.dataset.k)>=0; b.classList.toggle("on",on); b.setAttribute("aria-pressed",String(on)); b.disabled = !on && !!full(); });
    nx.disabled=!sel.length;
    const l=pane.querySelector("#quizNext"); if(l) l.textContent = quizStep===quizQs().length-1 ? tr("See my matches","Ver mis clubes") : tr("Next","Siguiente");
  };
  paint();
  pane.querySelectorAll(".quizopt").forEach(function(btn){
    btn.onclick=function(){
      const k=btn.dataset.k, at=sel.indexOf(k);
      if(Q.multi){ if(at>=0) sel.splice(at,1); else if(!full()) sel.push(k); }
      else { sel.length=0; sel.push(k); }
      paint(); // picking or dropping "Culture" adds or removes the next step, so the count updates
      const n=pane.querySelector(".quizstepn"), L=quizQs().length; if(n) n.textContent=tr('Question '+(quizStep+1)+' of '+L,'Pregunta '+(quizStep+1)+' de '+L);
    };
  });
  nx.onclick=function(){ if(!sel.length) return; quizStep++; if(quizStep>=quizQs().length) renderQuizResults("next"); else renderQuizStep("next"); quizFocusTitle(); };
  const bk=pane.querySelector("#quizBack"); if(bk) bk.onclick=function(){ quizStep--; renderQuizStep("back"); quizFocusTitle(); };
}
var MATCH_BAND = { strong:["Strong match","Muy buena opción"], good:["Good match","Buena opción"], some:["Worth a look","Vale la pena ver"] };
var MATCH_ACT = {
  compete:["members compete","sus miembros compiten"], make:["members build and make things","sus miembros construyen y crean cosas"],
  learn:["meetings are talks and lessons","las reuniones son charlas y lecciones"], stage:["members perform","sus miembros se presentan"],
  help:["members volunteer","sus miembros hacen voluntariado"], chill:["meetings are laid back","las reuniones son relajadas"]
};
function matchWhy(r){
  const w=r.why, t=r.tags, en=[], es=[];
  const lab=function(k){ if(k==="honors") return ["honors","honores"]; const o=ClubMatch.optOf("int",k); return o ? [o.t[0].toLowerCase(), o.t[1].toLowerCase()] : null; };
  const i1=w.interest && lab(w.interest), i2=w.interest2 && lab(w.interest2), act=w.act && MATCH_ACT[w.act];
  if(w.interest==="culture" && t.m && (quizAns.com||[]).indexOf(t.m)>=0){ en.push("A club for the community you picked"); es.push("Un club de la comunidad que elegiste"); }
  else if(w.interest==="honors"){ en.push("An honor society, for your goal of awards and honors"); es.push("Una sociedad de honor, para tu meta de premios y honores"); }
  else if(i1){ en.push("Fits your interest in "+i1[0]+(i2?" and "+i2[0]:"")); es.push("Va con tu interés en "+i1[1]+(i2?" y "+i2[1]:"")); }
  else { en.push("Close to some of your answers"); es.push("Se acerca a algunas de tus respuestas"); }
  if(act && t.q!=="l" && !t.auto){ en[0]+=", and "+act[0]; es[0]+=", y "+act[1]; }
  let line=tr(en[0]+".", es[0]+".");
  if(t.o==="s") line+=" "+tr("Membership has requirements.","Tiene requisitos para ser miembro.");
  if(t.q==="l" || t.auto) line+=" "+tr("Its listing is short, so ask the club for details.","Su descripción es corta, así que pregunta al club.");
  return line;
}
function matchCardHtml(r, rank){
  const c=r.club, b=ClubMatch.band(r.fit, r.tags);
  var desc=String(c.purpose||c.desc||"").replace(/\s+/g," ").trim(), first=(desc.match(/^.*?[.!?](\s|$)/)||[desc])[0].trim();
  if(first.length>110) first=first.slice(0,104).replace(/\s+\S*$/,"")+"…";
  if(first.length<12 || (r.tags.q==="l" && first.length<40)) first=""; // stub listings ("This club will go into.") add nothing
  var emails=Array.isArray(c.emails)?c.emails.filter(Boolean):[];
  var meet=c.meetingInfo?('<p class="matchmeet">'+CLUB_ICON.meet+'<span>'+clubEsc(c.meetingInfo)+'</span></p>'):"";
  return '<div class="matchcard">'+
    '<div class="matchtop"><h3>'+clubEsc(c.name)+'</h3></div>'+
    '<p class="matchband '+b+'"><span class="matchmeter" aria-hidden="true"><span style="width:'+Math.round(Math.max(.12,r.fit)*100)+'%"></span></span><b>'+qT(MATCH_BAND[b])+'</b></p>'+
    '<p class="matchwhy">'+clubEsc(matchWhy(r))+'</p>'+ (first?'<p class="matchdesc">'+clubEsc(first)+'</p>':'') + meet +
    (emails.length?'<a class="cbtn gold" href="https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(emails.join(","))+'" target="_blank" rel="noopener">'+CLUB_ICON.mail+'<span>'+tr("Email the club","Escribir al club")+'</span></a>':"")+'</div>';
}
function renderQuizResults(dir){
  quizProgress(100);
  const res=ClubMatch.top(quizAns, CLUBS, 3), ranked=res.top;
  const shown={}; ranked.forEach(function(r){ shown[r.club.name]=1; });
  const more=res.all.filter(function(r){ return !shown[r.club.name] && r.fit>=0.7; }).slice(0,3);
  let html='<h2 id="quizTitle" class="quizq">'+tr("Your top matches","Tus mejores opciones")+'</h2>';
  if(!clubsReady || !CLUBS.length) html+='<p class="note" id="quizWaiting" role="status">'+tr("The club list is still loading.","La lista de clubes todavía se está cargando.")+'</p>';
  else if(!ranked.length) html+='<p class="note">'+tr("No strong match yet. Try browsing all clubs.","Todavía no hay una opción clara. Prueba a ver todos los clubes.")+'</p>';
  else html+=ranked.map(matchCardHtml).join("");
  if(more.length) html+='<h3 class="matchmorehead">'+tr("Also worth a look","También vale la pena ver")+'</h3><ul class="matchmore">'+more.map(function(r){ return '<li><b>'+clubEsc(r.club.name)+'</b><span>'+qT(MATCH_BAND[ClubMatch.band(r.fit, r.tags)])+'</span></li>'; }).join("")+'</ul>';
  html+='<div class="quiznav"><button type="button" class="btn ghost" id="quizBack">'+tr("Back","Atrás")+'</button><button type="button" class="btn ghost" id="quizRetake">'+tr("Retake","Repetir")+'</button><button type="button" class="btn primary" id="quizDone">'+tr("Browse all clubs","Ver todos los clubes")+'</button></div>';
  const pane=quizSwap(html, dir); if(!pane) return;
  pane.querySelector("#quizBack").onclick=function(){ quizStep=quizQs().length-1; renderQuizStep("back"); quizFocusTitle(); };
  pane.querySelector("#quizRetake").onclick=function(){ quizStep=0; quizAns={}; renderQuizStep("back"); quizFocusTitle(); };
  pane.querySelector("#quizDone").onclick=function(){
    closeQuiz();
    const q=document.getElementById("clubSearch"), x=document.getElementById("clubClear"); if(q) q.value=""; if(x) x.hidden=true;
    clubQ=""; clubCat="all"; clubsExpanded=true; renderClubs();
  };
}
(function(){ const b=document.getElementById("findClubBtn"); if(b) b.addEventListener("click", openMatch); })();

/* =====================================================
   Google sign-in (real, via Google Identity Services)
   Works as soon as CONFIG.googleClientId is set — steps in
   backend/README.md. Without it the dialog explains itself.
===================================================== */
const SIGNIN_KEY = "fh_signin_v1";
const signedIn = { name:"", email:"", picture:"" };
let gsiFailed = false; // set when Google's sign-in script is blocked or broken
const _signinBtn = document.getElementById("signinBtn");
const _signinDefaultHTML = _signinBtn ? _signinBtn.innerHTML : "Sign in";
function decodeJwt(tok){
  const part = tok.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
  return JSON.parse(decodeURIComponent(atob(part).split("").map(c=>"%"+("00"+c.charCodeAt(0).toString(16)).slice(-2)).join("")));
}
function _saveSignin(){ try{ localStorage.setItem(SIGNIN_KEY, JSON.stringify(signedIn)); }catch(e){} }
function _clearSignin(){ try{ localStorage.removeItem(SIGNIN_KEY); }catch(e){} }
function _loadSignin(){ try{ const s=JSON.parse(localStorage.getItem(SIGNIN_KEY)||"null"); if(s && s.email && typeof s.email==="string"){ signedIn.name=typeof s.name==="string"?s.name:""; signedIn.email=s.email; signedIn.picture=typeof s.picture==="string"?s.picture:""; return true; } }catch(e){} return false; }
function applySignedInUI(){
  renderHello();
  if(!_signinBtn) return;
  if(signedIn.email){
    // Built with DOM nodes: the photo URL and name never go through innerHTML, and only a
    // Google profile-photo URL is used.
    _signinBtn.textContent = "";
    if(/^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//i.test(signedIn.picture||"")){
      const img = document.createElement("img");
      img.alt = ""; img.referrerPolicy = "no-referrer"; img.src = signedIn.picture;
      _signinBtn.appendChild(img);
    }
    const nm = document.createElement("span"); nm.setAttribute("data-noi18n",""); nm.textContent = (signedIn.name||"").split(" ")[0] || (NATIVE ? tr("You","Tú") : tr("Account","Cuenta"));
    _signinBtn.appendChild(nm);
    _signinBtn.setAttribute("aria-label", NATIVE ? tr("Your name and Schoology","Tu nombre y Schoology") : tr("Signed in as ","Sesión iniciada como ")+(/^schoology:/.test(signedIn.email) ? (signedIn.name||"Schoology") : signedIn.email));
  } else {
    _signinBtn.innerHTML = _signinDefaultHTML;
    _signinBtn.setAttribute("aria-label",tr("Sign in","Iniciar sesión"));
  }
}
function refreshSigninDialog(){
  renderSgyStep();
  if(NATIVE){ refreshNativeProfile(); return; }
  const blurb=document.getElementById("signinBlurb"), gsi=document.getElementById("gsiBtn"), note=document.getElementById("signinNote"), out=document.getElementById("signoutBtn");
  if(signedIn.email){
    if(blurb){ const who = /^schoology:/.test(signedIn.email) ? (signedIn.name || "Schoology") + " (Schoology)" : signedIn.email; blurb.textContent = tr("Signed in as "+who+".","Sesión iniciada como "+who+"."); }
    if(gsi) gsi.hidden = true; if(note) note.hidden = true; if(out) out.hidden = false;
  } else {
    if(blurb) blurb.textContent = (SGY_OAUTH
      ? tr("Sign in with Schoology to see your grades and assignments, or with your school Google account.","Inicia sesión con Schoology para ver tus calificaciones y tareas, o con tu cuenta escolar de Google.")
      : tr("Sign in with your school Google account to see your name on the app and connect your Schoology calendar.","Inicia sesión con tu cuenta escolar de Google para ver tu nombre en la app y conectar tu calendario de Schoology."));
    if(out) out.hidden = true;
    // No Google button when the client ID is missing or Google's script didn't load
    // (Securly on school Wi-Fi): the note says why instead of an empty dialog.
    const unavailable = !CONFIG.googleClientId || gsiFailed;
    if(gsi) gsi.hidden = unavailable;
    if(note){
      note.hidden = !unavailable;
      if(unavailable) note.textContent = !CONFIG.googleClientId
        ? tr("Google sign-in isn't set up yet.","El inicio de sesión con Google todavía no está listo.")
        : tr("Google sign-in isn't reachable on this network right now.","El inicio de sesión con Google no está disponible en esta red por ahora.");
    }
  }
}
function onGoogleCred(resp){
  try{
    const p = decodeJwt(resp.credential);
    if(signedIn.email && p.email !== signedIn.email && window.resetFelipe) window.resetFelipe();
    signedIn.name = p.name || ""; signedIn.email = p.email || ""; signedIn.picture = p.picture || "";
    _saveSignin(); applySignedInUI();
    const csName = document.getElementById("csName");
    if(csName && !csName.value) csName.value = signedIn.name;
    if(sgyBusy || (sgy && sgy.email !== signedIn.email)) sgyForget();
    refreshSigninDialog(); renderSchoology(); sgyRefresh(false);
    // A school account that hasn't connected Schoology stays in the dialog for step 2.
    const d=document.getElementById("signinDialog");
    if(d && d.open && (sgyConnected() || !isSchoolEmail(signedIn.email))) d.close();
    else if(d && d.open){ const f=document.getElementById("sgyFeed"); if(f) f.focus(); }
  }catch(e){ /* ignore a bad credential */ }
}
function signOut(){
  if(NATIVE){
    signedIn.name=""; sgyForget(); _saveSignin();
    if(window.resetFelipe) window.resetFelipe();
    applySignedInUI(); refreshSigninDialog(); renderSchoology();
    const n=document.getElementById("nativeName"); if(n) n.value="";
    return;
  }
  signedIn.name=""; signedIn.email=""; signedIn.picture="";
  _clearSignin(); sgyForget();
  if(window.resetFelipe) window.resetFelipe(); // the chat can hold this student's assignments
  try{ if(window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); }catch(e){}
  applySignedInUI(); refreshSigninDialog(); renderSchoology();
  const d=document.getElementById("signinDialog"); if(d && d.open) d.close();
}
function initGoogleSignin(){
  if(NATIVE){
    // Always "signed in" on the phone: the profile is only an optional first name.
    if(signedIn.email!==NATIVE_ID){ signedIn.email=NATIVE_ID; signedIn.picture=""; _saveSignin(); }
    applySignedInUI(); refreshSigninDialog(); return;
  }
  if(!CONFIG.googleClientId){ refreshSigninDialog(); return; }
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.defer = true;
  const failed = ()=>{ gsiFailed = true; refreshSigninDialog(); };
  s.onload = ()=>{
    // A filter can answer with its own block page, which "loads" but defines nothing.
    try{
      google.accounts.id.initialize({ client_id: CONFIG.googleClientId, callback: onGoogleCred, auto_select: false,
        hd: "student.fuhsd.org" }); // pre-selects the school account in Google's chooser
      google.accounts.id.renderButton(document.getElementById("gsiBtn"),
        { theme:"filled_black", size:"large", shape:"pill", text:"signin_with" });
    }catch(e){ failed(); }
  };
  s.onerror = failed;
  document.head.appendChild(s);
}
/* iOS app: the dialog holds an optional first name (stays on this phone) and the Schoology step. */
function refreshNativeProfile(){
  const t=document.getElementById("signinTitle"), blurb=document.getElementById("signinBlurb"), gsi=document.getElementById("gsiBtn"), note=document.getElementById("signinNote"), out=document.getElementById("signoutBtn");
  if(t) t.textContent = tr("Your name and Schoology","Tu nombre y Schoology");
  if(blurb) blurb.textContent = tr("Add your first name to see it on Home. It stays on this phone.","Agrega tu nombre para verlo en Inicio. Se queda en este teléfono.");
  if(note) note.hidden = true;
  if(out){ out.hidden = !(signedIn.name || sgyConnected()); out.textContent = tr("Clear my info","Borrar mis datos"); }
  if(gsi){
    gsi.hidden = false;
    if(!document.getElementById("nativeName")){
      gsi.innerHTML = '<div class="field"><label for="nativeName">'+clubEsc(tr("First name","Nombre"))+'</label>'+
        '<div class="sgypaste"><input type="text" id="nativeName" maxlength="40" autocomplete="given-name" autocapitalize="words" spellcheck="false">'+
        '<button type="button" class="btn primary" id="nativeNameSave">'+clubEsc(tr("Save","Guardar"))+'</button></div></div>';
      document.getElementById("nativeNameSave").addEventListener("click", saveNativeName);
      document.getElementById("nativeName").addEventListener("keydown", function(ev){ if(ev.key==="Enter"){ ev.preventDefault(); saveNativeName(); } });
    }
    const i=document.getElementById("nativeName"); if(i && document.activeElement!==i) i.value = signedIn.name||"";
  }
}
function saveNativeName(){
  const i=document.getElementById("nativeName"); if(!i) return;
  signedIn.name = i.value.trim().replace(/\s+/g," ").slice(0,40);
  _saveSignin(); applySignedInUI(); refreshNativeProfile();
  const csName=document.getElementById("csName"); if(csName && !csName.value) csName.value=signedIn.name;
  if(window.FHNative) window.FHNative.tap();
}
if(_signinBtn) _signinBtn.addEventListener("click", ()=>{ refreshSigninDialog(); document.getElementById("signinDialog").showModal(); });
(function(){ const out=document.getElementById("signoutBtn"); if(out) out.addEventListener("click", signOut); })();
/* =====================================================
   Schoology calendar (step 2 of sign-in)
   A student signs in with their school Google account, then pastes their personal
   Schoology iCal link once (Schoology: Settings > Share your Schoology Calendar).
   /api/schoology reads it and returns the next 60 days. The link and the last good
   list stay only in this browser (localStorage fh_schoology_v1), tied to the signed-in
   email, and are cleared on sign-out. A failed refresh keeps the last good list.
===================================================== */
const SGY_KEY = "fh_schoology_v1";
const SGY_API = API_BASE + "/api/schoology";
const SGY_SETTINGS_URL = "https://fuhsd.schoology.com/settings/account";
const SGY_HIDE_INVITE = "fh_schoology_invite_hidden";
const SGY_REFRESH_MS = 10*60*1000;
const SGY_FEED_RE = /^(?:webcal|https?):\/\/[a-z0-9-]+\.schoology\.com\/calendar\/feed\/ical\/\d{4,20}\/[0-9a-f]{16,64}\/ical\.ics$/i;
let sgy = null;            // { email, feed | token, items, grades, fetchedAt, dead }
// Sign in with Schoology (three-legged OAuth, like Bessy/StudyBuddy): web only. The iOS app keeps
// the iCal link, since its web view can't take the redirect back from Schoology.
// It only shows once the server holds a Schoology API key (/api/schoology-auth?ready=1); until then
// students connect with the calendar link. The last answer is remembered so the button doesn't flicker.
const SGY_READY_KEY = "fh_sgy_ready_v1";
let SGY_OAUTH = !NATIVE && (!!SGY_RETURN || (function(){ try{ return localStorage.getItem(SGY_READY_KEY)==="1"; }catch(e){ return false; } })());
const SGY_AUTH_URL = API_BASE + "/api/schoology-auth?start=1";
async function sgyCheckReady(){
  if(NATIVE || SGY_RETURN) return;
  try{
    const r = await fetch("/api/schoology-auth?ready=1");
    const j = r.ok ? await r.json() : null;
    if(!j || typeof j.ready!=="boolean") return;
    try{ localStorage.setItem(SGY_READY_KEY, j.ready ? "1" : "0"); }catch(e){}
    if(j.ready !== SGY_OAUTH){ SGY_OAUTH = j.ready; refreshSigninDialog(); renderSchoology(); }
  }catch(e){}
}
let sgyBusy = false, sgyLastTry = 0, sgyFilter = "all", sgyQuery = "", sgyShowAll = false;
let sgyStepMsg = { text:"", bad:false };
let sgyAuthMsg = "";       // why "Sign in with Schoology" didn't finish

function isSchoolEmail(e){ return (NATIVE && e===NATIVE_ID) || /@(student\.)?fuhsd\.org$/i.test(String(e||"")) || /^schoology:\d+$/.test(String(e||"")); }
function sgySrc(){ return sgy ? (sgy.token ? { token: sgy.token } : { feed: sgy.feed }) : null; }
// Pilot rule (Abir, 2026-12-15): what comes from "Sign in with Schoology" never goes to an AI.
// Felipe still answers about it, from the data itself. Set to true only after the pilot, and
// update the sign-in note, the Privacy page and the district first. The calendar link is separate.
const SGY_SIGNIN_AI = false;
function sgyNoAI(){ return !!(sgy && sgy.token) && !SGY_SIGNIN_AI; }
function sgyConnected(){ return !!(sgy && (sgy.feed || sgy.token) && signedIn.email && sgy.email === signedIn.email); }
function sgyLoad(){ try{ const v=JSON.parse(localStorage.getItem(SGY_KEY)||"null"); if(v && ((typeof v.feed==="string" && v.feed) || (typeof v.token==="string" && v.token)) && v.email){ sgy=v; if(!Array.isArray(sgy.items)) sgy.items=[]; if(!Array.isArray(sgy.grades)) sgy.grades=[]; sgy.items=sgy.items.filter(function(e){ return e && typeof e.title==="string" && /^\d{4}-\d{2}-\d{2}/.test(e.date); }); } }catch(e){} }
function sgySave(){ try{ if(sgy) localStorage.setItem(SGY_KEY, JSON.stringify(sgy)); }catch(e){} }
// Bumped on sign-out, disconnect and account change, so a request that was already on its way
// can't save its answer for the wrong student (or after sign-out).
let sgySeq = 0;
function sgyForget(){ sgySeq++; sgyBusy=false; sgyFilter="all"; sgyQuery=""; sgyShowAll=false; sgy=null; sgyStepMsg={text:"",bad:false}; 
  // Grade history and the "New" marks go too. Plain names: this can run before their consts below.
  ["fh_schoology_v1","fh_sgy_hist_v1","fh_sgy_seen_v1"].forEach(function(k){ try{ localStorage.removeItem(k); }catch(e){} }); }
function sgyClean(raw){ return String(raw||"").trim().replace(/^["'<]+|["'>]+$/g,""); }

async function sgyFetch(src){
  const ctrl = typeof AbortController!=="undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 15000) : null;
  try{
    const res = await fetch(SGY_API, { method:"POST", headers:{ "Content-Type":"application/json" },
      body: JSON.stringify(typeof src==="string" ? { feed: src } : src), signal: ctrl ? ctrl.signal : undefined });
    let body = null; try{ body = await res.json(); }catch(e){}
    if(res.ok && body && body.ok && Array.isArray(body.items))
      return { items: body.items, grades: Array.isArray(body.grades) ? body.grades : null, profile: body.profile || null, fetchedAt: body.fetchedAt };
    return { error: (body && body.error) || "unreachable" };
  }catch(e){ return { error:"unreachable" }; }
  finally{ if(timer) clearTimeout(timer); }
}

function sgyFocusFeed(){ const d=document.getElementById("signinDialog"), f=document.getElementById("sgyFeed"); if(d && d.open && f) f.focus(); }
async function sgyConnect(raw){
  const feed = sgyClean(raw);
  if(!SGY_FEED_RE.test(feed)){
    sgyStepMsg = { bad:true, text: tr("That doesn't look like a Schoology calendar link. It starts with webcal:// and ends with ical.ics.",
      "Eso no parece un enlace de calendario de Schoology. Empieza con webcal:// y termina con ical.ics.") };
    renderSgyStep(); sgyFocusFeed(); return;
  }
  if(!signedIn.email){
    sgyStepMsg = { bad:true, text: tr("Sign in first (with Schoology or Google), then paste the link.","Primero inicia sesión (con Schoology o Google) y luego pega el enlace.") };
    renderSgyStep(); sgyFocusFeed(); return;
  }
  sgyBusy = true; sgyStepMsg = { bad:false, text: tr("Connecting to Schoology…","Conectando con Schoology…") }; renderSgyStep();
  const seq = sgySeq, owner = signedIn.email;
  const r = await sgyFetch(feed);
  if(seq !== sgySeq || !owner || signedIn.email !== owner) return; // signed out or switched meanwhile
  sgyBusy = false;
  if(r.items){
    sgy = { email: owner, feed: feed, items: r.items, fetchedAt: r.fetchedAt || new Date().toISOString(), dead:false };
    sgySave(); sgyLastTry = Date.now();
    sgyStepMsg = { bad:false, text:"" };
    renderSchoology(); renderSgyStep();
    const d=document.getElementById("signinDialog"); if(d && d.open) d.close();
    return;
  }
  sgyStepMsg = { bad:true, text: r.error==="dead-link"
    ? tr("Schoology didn't accept that link. It may have been reset. Copy the link again from Schoology and paste it here.",
         "Schoology no aceptó ese enlace. Puede que se haya restablecido. Copia el enlace otra vez desde Schoology y pégalo aquí.")
    : r.error==="bad-link"
    ? tr("That doesn't look like a Schoology calendar link. It starts with webcal:// and ends with ical.ics.",
         "Eso no parece un enlace de calendario de Schoology. Empieza con webcal:// y termina con ical.ics.")
    : tr("We couldn't reach Schoology just now. Please try again in a minute.",
         "No pudimos conectar con Schoology en este momento. Inténtalo de nuevo en un minuto.") };
  renderSgyStep(); sgyFocusFeed();
}

// Quiet background refresh: on load, on return to the app and with the live-data timer,
// at most every 10 minutes. Failures keep the last good list; only a link Schoology no
// longer accepts is shown (with a Reconnect button), since only the student can fix it.
async function sgyRefresh(force){
  if(!sgyConnected() || sgyBusy || !navigator.onLine) return;
  const age = Date.now() - (Date.parse(sgy.fetchedAt||"")||0);
  if(!force && (age < SGY_REFRESH_MS || Date.now()-sgyLastTry < 60000)) return;
  sgyLastTry = Date.now(); sgyBusy = true;
  const seq = sgySeq;
  const r = await sgyFetch(sgySrc());
  if(seq !== sgySeq) return;
  sgyBusy = false;
  if(!sgyConnected()) return;
  if(r.items){ sgy.items = r.items; if(r.grades){ sgy.grades = r.grades; sgyTrackGrades(r.grades); } sgy.fetchedAt = r.fetchedAt || new Date().toISOString(); sgy.dead = false; sgySave(); renderSchoology(); }
  else if(r.error==="dead-link"){ sgy.dead = true; sgySave(); renderSchoology(); }
}

/* ---------- helpers for the lists ---------- */
const SGY_ICONS = {
  assignment:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M10 13h6M10 17h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  quiz:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 4h14v16H5z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 9l1.5 1.5L13 7.5M8.5 15l1.5 1.5L13 13.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  discussion:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16v10H9l-5 4z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  event:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" stroke="currentColor" stroke-width="2"/><path d="M4 10h16M9 3v4M15 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};
const SGY_OUT = '<svg class="go" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M10 6H5v13h13v-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function sgyTypeName(t, n){
  const many = n!==1;
  if(t==="assignment") return many ? tr("Assignments","Tareas") : tr("Assignment","Tarea");
  if(t==="quiz") return many ? tr("Quizzes and tests","Pruebas y exámenes") : tr("Quiz or test","Prueba o examen");
  if(t==="discussion") return many ? tr("Discussions","Debates") : tr("Discussion","Debate");
  return many ? tr("Events","Eventos") : tr("Event","Evento");
}
function sgyDayLabel(key){
  const today = todayKeyPST();
  const t = new Date(+today.slice(0,4), +today.slice(5,7)-1, +today.slice(8,10));
  const d = new Date(+key.slice(0,4), +key.slice(5,7)-1, +key.slice(8,10));
  const diff = Math.round((d - t)/86400000);
  const long = d.toLocaleDateString(tr("en-US","es-US"), { weekday:"long", month:"short", day:"numeric" });
  if(diff===0) return { main: tr("Today","Hoy"), sub: long };
  if(diff===1) return { main: tr("Tomorrow","Mañana"), sub: long };
  return { main: d.toLocaleDateString(tr("en-US","es-US"), { weekday:"long" }), sub: d.toLocaleDateString(tr("en-US","es-US"), { month:"short", day:"numeric" }) };
}
function sgyUpcoming(){
  if(!sgyConnected() || !Array.isArray(sgy.items)) return [];
  const today = todayKeyPST();
  return sgy.items.filter(function(e){ return e && e.date >= today; });
}
function sgyTimeText(e){
  if(e.allDay) return tr("All day","Todo el día");
  return (e.type==="event" ? "" : tr("Due ","Para las ")) + e.time;
}
function sgyRow(e, withDay){
  const lab = withDay ? sgyDayLabel(e.date) : null, near = lab && (lab.main===tr("Today","Hoy") || lab.main===tr("Tomorrow","Mañana"));
  const day = lab ? lab.main + ", " + (near ? "" : lab.sub + ", ") : "";
  let when = sgyTimeText(e);
  if(withDay) when = when.charAt(0).toLowerCase() + when.slice(1);
  const meta = clubEsc(day + when) + " &middot; " + clubEsc(sgyTypeName(e.type,1));
  const inner = '<span class="ico '+clubEsc(e.type)+'">'+(SGY_ICONS[e.type]||SGY_ICONS.event)+'</span>'+
    '<span class="txt"><b>'+clubEsc(e.title)+'</b><span class="m">'+meta+'</span>'+
    (e.desc && !withDay ? '<span class="d">'+clubEsc(e.desc)+'</span>' : '')+'</span>';
  if(/^https:\/\/[a-z0-9-]+\.schoology\.com\//i.test(e.url||""))
    return '<a class="sgyrow" href="'+clubEsc(e.url)+'" target="_blank" rel="noopener" aria-label="'+clubEsc(e.title+", "+day+when+". "+tr("Opens in Schoology","Se abre en Schoology"))+'">'+inner+SGY_OUT+'</a>';
  return '<div class="sgyrow">'+inner+'</div>';
}
function sgyInviteHTML(where){
  const school = !SGY_OAUTH && signedIn.email && !isSchoolEmail(signedIn.email);
  return '<div class="card sgyinvite">'+
    '<span class="ico" aria-hidden="true">'+SGY_ICONS.assignment+'</span>'+
    '<div class="txt"><h3>'+clubEsc(SGY_OAUTH ? tr("See your grades and assignments here","Ve tus calificaciones y tareas aquí") : tr("See your Schoology calendar here","Ve tu calendario de Schoology aquí"))+'</h3>'+
    '<p>'+clubEsc(school
      ? tr("To connect Schoology, sign in with your @student.fuhsd.org account.","Para conectar Schoology, inicia sesión con tu cuenta @student.fuhsd.org.")
      : SGY_OAUTH ? tr("Sign in once with your school account to see your grades and everything due, sorted by day.",
           "Inicia sesión una vez con tu cuenta escolar para ver tus calificaciones y todo lo pendiente, ordenado por día.")
      : tr("Your assignments, quizzes and class events, sorted by day.",
           "Tus tareas, pruebas y eventos de clase, ordenados por día."))+'</p>'+
    '<div class="btnrow">'+(SGY_OAUTH
      ? '<a class="btn primary" href="'+SGY_AUTH_URL+'" data-sgy="oauth">'+clubEsc(tr("Sign in with Schoology","Inicia sesión con Schoology"))+'</a>'
      : '<button type="button" class="btn primary" data-sgy="open">'+clubEsc(tr("Connect Schoology","Conectar Schoology"))+'</button>')+
    (where==="home" ? '<button type="button" class="btn ghost" data-sgy="hide">'+clubEsc(tr("Not now","Ahora no"))+'</button>' : '')+
    '</div></div></div>';
}
function sgyDeadHTML(){
  if(sgy && sgy.token) return '<div class="card sgynote" role="status"><p>'+clubEsc(tr("Schoology signed you out, so this may be out of date. Sign in again to refresh it.",
    "Schoology cerró tu sesión, así que esto puede estar desactualizado. Inicia sesión otra vez para actualizarlo."))+'</p>'+
    '<a class="btn gold" href="'+SGY_AUTH_URL+'" data-sgy="oauth">'+clubEsc(tr("Sign in again","Iniciar sesión otra vez"))+'</a></div>';
  return '<div class="card sgynote" role="status"><p>'+clubEsc(tr("Your Schoology link stopped working, so this list may be out of date. Schoology may have reset it. Copy the link again to reconnect.",
    "Tu enlace de Schoology dejó de funcionar, así que esta lista puede estar desactualizada. Puede que Schoology lo haya restablecido. Copia el enlace otra vez para reconectar."))+'</p>'+
    '<button type="button" class="btn gold" data-sgy="open">'+clubEsc(tr("Reconnect","Reconectar"))+'</button></div>';
}

/* ---------- Grades (Sign in with Schoology only) ----------
   The list (Home and Schedule) shows each class's Schoology grade, letter, a small trend line
   and a "New" mark for grades that came in since the student last opened that class. Tapping a
   class opens its page: the trend graph, category weights, every graded item, what-if scores
   (change any score, score upcoming work, or add a made-up assignment), and a final exam
   calculator. What-if changes stay in memory only; GradeMath (grade-math.js) does the math. */
const GM = window.GradeMath;
const SGY_SEEN_KEY = "fh_sgy_seen_v1";   // { sectionId: [graded item ids already seen] }
const sgyWhatIf = {};                    // sectionId → { scores:{id:number|"drop"}, extra:[{title,score,max,cat}] }
let sgyGradeOpen = "", sgyFinal = { weight: 20, target: 90 };
function sgyPct(v){ return v==null ? "–" : (Math.round(v*10)/10) + "%"; }
function sgyGradeBand(v){ return v==null ? "" : v>=90 ? "a" : v>=80 ? "b" : v>=70 ? "c" : "low"; }
function sgyGrades(){ return (sgyConnected() && Array.isArray(sgy.grades)) ? sgy.grades : []; }
function sgySeen(){ try{ return JSON.parse(localStorage.getItem(SGY_SEEN_KEY)||"{}") || {}; }catch(e){ return {}; } }
// First time a class shows up, everything counts as seen (no wall of "New").
function sgyNewIds(c){
  const seen = sgySeen(), ids = (c.work||[]).filter(function(w){ return w.score!=null || w.missing; }).map(function(w){ return w.id; });
  if(!seen[c.sectionId]){ seen[c.sectionId] = ids; try{ localStorage.setItem(SGY_SEEN_KEY, JSON.stringify(seen)); }catch(e){} return []; }
  const had = {}; seen[c.sectionId].forEach(function(i){ had[i]=1; });
  return ids.filter(function(i){ return !had[i]; });
}
function sgyMarkSeen(c){
  const seen = sgySeen();
  seen[c.sectionId] = (c.work||[]).filter(function(w){ return w.score!=null || w.missing; }).map(function(w){ return w.id; });
  try{ localStorage.setItem(SGY_SEEN_KEY, JSON.stringify(seen)); }catch(e){}
}
// Remembers each class's grade between visits, so a change shows as ▲/▼ for a week.
const SGY_HIST_KEY = "fh_sgy_hist_v1";   // { sectionId: { pct, prev, at } }
function sgyHist(){ try{ return JSON.parse(localStorage.getItem(SGY_HIST_KEY)||"{}") || {}; }catch(e){ return {}; } }
function sgyTrackGrades(list){
  const h = sgyHist(), now = Date.now();
  (list||[]).forEach(function(c){
    if(c.pct==null) return;
    const o = h[c.sectionId];
    if(!o) h[c.sectionId] = { pct:c.pct, prev:null, at:0 };
    else if(Math.abs(o.pct - c.pct) >= 0.05) h[c.sectionId] = { pct:c.pct, prev:o.pct, at:now };
  });
  try{ localStorage.setItem(SGY_HIST_KEY, JSON.stringify(h)); }catch(e){}
}
function sgyChange(c){
  const o = sgyHist()[c.sectionId];
  if(!o || o.prev==null || !o.at || Date.now()-o.at > 7*86400000) return null;
  const delta = Math.round((o.pct - o.prev)*10)/10; if(!delta) return null;
  const since = new Date(o.at).toLocaleDateString(tr("en-US","es-US"), { weekday:"short" });
  return { delta: delta, since: since };
}
function sgyMissingAll(){
  const out = [];
  sgyGrades().forEach(function(c){ (c.work||[]).forEach(function(w){ if(w.missing) out.push({ c:c, w:w }); }); });
  return out.sort(function(a,b){ return (b.w.due||"") < (a.w.due||"") ? -1 : 1; });
}
function sgySpark(pts){
  if(!pts || pts.length < 2) return "";
  const W=64, H=24, ys=pts.map(function(p){ return p.pct; });
  let lo=Math.min.apply(null,ys), hi=Math.max.apply(null,ys); if(hi-lo<4){ lo-=2; hi+=2; }
  const d = GM.smoothPath(pts.map(function(p,i){ return [i/(pts.length-1)*W, H-2-(p.pct-lo)/(hi-lo)*(H-4)]; }));
  const up = ys[ys.length-1] >= ys[0];
  return '<svg class="spark '+(up?"up":"down")+'" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" aria-hidden="true"><path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function sgyGradesHTML(compact){
  const g = sgyGrades();
  if(!g.length) return "";
  const gpa = GM ? GM.gpa(g) : null;
  let html = '<div class="sechead"><h'+(compact?2:3)+' id="h-sgygrades'+(compact?'h':'')+'">'+clubEsc(tr("Your grades","Tus calificaciones"))+'</h'+(compact?2:3)+'><span class="rule" aria-hidden="true"></span>'+
    (gpa!=null ? '<span class="gpachip" title="'+clubEsc(tr("Unweighted estimate from your current class grades","Estimado sin ponderar con tus calificaciones actuales"))+'">'+clubEsc(tr("GPA est. ","Prom. est. "))+gpa.toFixed(2)+'</span>' : '')+'</div>';
  html += '<div class="sgylist sgygrades">';
  g.forEach(function(c){
    const fresh = sgyNewIds(c).length, wi = GM && GM.hasWhatIf(sgyWhatIf[c.sectionId]), ch = sgyChange(c);
    const meta = [c.period, c.missing ? tr(c.missing+" missing", c.missing+" sin entregar") : "", wi ? tr("what-if on","con simulación") : ""].filter(Boolean).join(" · ");
    html += '<button type="button" class="sgyrow sgygrade" data-sgyg="'+clubEsc(c.sectionId)+'" aria-haspopup="dialog" aria-label="'+clubEsc(c.course+", "+sgyPct(c.pct)+(fresh?", "+tr(fresh+" new grades",fresh+" calificaciones nuevas"):"")+". "+tr("Open class grades","Abrir calificaciones de la clase"))+'">'+
      '<span class="gpct '+sgyGradeBand(c.pct)+'">'+clubEsc(sgyPct(c.pct))+'<small>'+clubEsc(GM?GM.letter(c.pct):"")+
        (ch ? ' <i class="gch '+(ch.delta>0?"up":"down")+'">'+(ch.delta>0?"▲":"▼")+Math.abs(ch.delta)+'</i>' : '')+'</small></span>'+
      '<span class="txt"><b>'+clubEsc(c.course)+(fresh?' <span class="newtag">'+clubEsc(tr("New","Nuevo"))+(fresh>1?' '+fresh:'')+'</span>':'')+'</b>'+(meta?'<span class="m">'+clubEsc(meta)+'</span>':'')+'</span>'+
      (compact ? '' : (GM ? sgySpark(GM.trend(c)) : ''))+
      '<svg class="go" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  });
  html += '</div>';
  const miss = sgyMissingAll();
  if(miss.length){
    if(compact) html += '<div class="card sgymiss"><p><b>'+clubEsc(tr(miss.length+" missing "+(miss.length===1?"assignment":"assignments"),miss.length+(miss.length===1?" tarea sin entregar":" tareas sin entregar")))+'</b> '+
      clubEsc(tr("Turning these in is the fastest way to raise your grade.","Entregarlas es la forma más rápida de subir tu calificación."))+'</p>'+
      '<a class="btn ghost" href="#schedule" data-nav="schedule" data-schedpane="sgy">'+clubEsc(tr("See them","Verlas"))+'</a></div>';
    else html += '<div class="sechead"><h3>'+clubEsc(tr("Missing work","Tareas sin entregar"))+' <small class="n">'+miss.length+'</small></h3><span class="rule" aria-hidden="true"></span></div>'+
      '<div class="sgylist sgymisslist">'+miss.slice(0,10).map(function(m){
        const gain = GM ? GM.project(m.c, { scores: (function(){ const o={}; o[m.w.id]=m.w.max; return o; })(), extra:[] }).delta : 0;
        return '<button type="button" class="sgyrow" data-sgyg="'+clubEsc(m.c.sectionId)+'"><span class="txt"><b>'+clubEsc(m.w.title)+'</b><span class="m">'+clubEsc(m.c.course+(m.w.due?" · "+tr("was due ","vencía ")+m.w.due.slice(5).replace("-","/"):""))+'</span></span>'+
          (gain>0 ? '<span class="gain">'+clubEsc(tr("up to +"+gain+"%","hasta +"+gain+"%"))+'</span>' : '')+'</button>';
      }).join("")+'</div>';
  }
  return html;
}

/* ---------- One class: graph, categories, what-if, final calculator ---------- */
function sgyChart(pts, proj){
  if(!pts.length) return '<p class="note">'+clubEsc(tr("The graph shows up once a few things are graded.","La gráfica aparece cuando haya algunas calificaciones."))+'</p>';
  const W=320, H=150, L=34, R=10, T=10, B=24, ys=pts.map(function(p){ return p.pct; });
  if(proj!=null) ys.push(proj);
  let lo=Math.floor(Math.min.apply(null,ys)/10)*10, hi=Math.ceil(Math.max.apply(null,ys)/10)*10;
  if(hi-lo<20){ lo=Math.max(0,hi-20); } if(hi===lo) hi=lo+10;
  const n = pts.length + (proj!=null?1:0);
  const x = function(i){ return L + (n<2 ? (W-L-R)/2 : i/(n-1)*(W-L-R)); }, y = function(v){ return T + (hi-v)/(hi-lo)*(H-T-B); };
  let g = '';
  for(let v=lo; v<=hi; v+=10) g += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v).toFixed(1)+'" y2="'+y(v).toFixed(1)+'" class="grid"/><text x="'+(L-6)+'" y="'+(y(v)+4).toFixed(1)+'" text-anchor="end">'+v+'</text>';
  const d = GM.smoothPath(pts.map(function(p,i){ return [x(i), y(p.pct)]; }));
  const area = d + " L"+x(pts.length-1).toFixed(1)+" "+(H-B)+" L"+x(0).toFixed(1)+" "+(H-B)+" Z";
  sgyChartPts = pts.map(function(p,i){ return { x:x(i), y:y(p.pct), pct:p.pct, date:p.date, titles:p.titles||[] }; });
  if(proj!=null) sgyChartPts.push({ x:x(n-1), y:y(proj), pct:proj, date:"", titles:[tr("With your what-if changes","Con tus cambios simulados")] });
  const last = pts[pts.length-1];
  // Bessy-style: a smooth line, one dot for "now"; tap or drag to read any point.
  let dots = '<circle class="now" cx="'+x(pts.length-1).toFixed(1)+'" cy="'+y(last.pct).toFixed(1)+'" r="4.5"/>';
  if(proj!=null) dots += '<line class="proj" x1="'+x(pts.length-1).toFixed(1)+'" y1="'+y(last.pct).toFixed(1)+'" x2="'+x(n-1).toFixed(1)+'" y2="'+y(proj).toFixed(1)+'"/><circle class="proj" cx="'+x(n-1).toFixed(1)+'" cy="'+y(proj).toFixed(1)+'" r="4.5"/>';
  const fmtD = function(k){ return new Date(+k.slice(0,4), +k.slice(5,7)-1, +k.slice(8,10)).toLocaleDateString(tr("en-US","es-US"), { month:"short", day:"numeric" }); };
  const lab = '<text x="'+L+'" y="'+(H-6)+'">'+clubEsc(fmtD(pts[0].date))+'</text><text x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end">'+clubEsc(proj!=null?tr("What-if","Simulación"):fmtD(last.date))+'</text>';
  const summary = tr("Grade over time, from "+sgyPct(pts[0].pct)+" on "+fmtD(pts[0].date)+" to "+sgyPct(last.pct)+" now"+(proj!=null?", what-if "+sgyPct(proj):"")+".",
    "Calificación en el tiempo, de "+sgyPct(pts[0].pct)+" el "+fmtD(pts[0].date)+" a "+sgyPct(last.pct)+" ahora"+(proj!=null?", simulación "+sgyPct(proj):"")+".");
  return '<div class="gchartwrap"><svg class="gchart" viewBox="0 0 '+W+' '+H+'" tabindex="0" role="img" aria-label="'+clubEsc(summary+" "+tr("Use the arrow keys or drag to see each point.","Usa las flechas o desliza para ver cada punto."))+'">'+g+
    '<defs><linearGradient id="gfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8F1106" stop-opacity=".22"/><stop offset="1" stop-color="#8F1106" stop-opacity="0"/></linearGradient></defs>'+
    '<path class="area" d="'+area+'"/><path class="line" d="'+d+'"/>'+dots+lab+
    '<line class="gguide" x1="0" x2="0" y1="'+T+'" y2="'+(H-B)+'" hidden/><circle class="gfocus" r="6" hidden/></svg><div class="gtip" role="status" aria-live="polite" hidden></div></div>';
}
let sgyChartPts = [], sgyChartI = -1;
function sgyChartShow(svg, i){
  if(!sgyChartPts.length) return;
  i = Math.max(0, Math.min(sgyChartPts.length-1, i)); sgyChartI = i;
  const p = sgyChartPts[i], wrap = svg.parentNode, tip = wrap.querySelector(".gtip");
  const gl = svg.querySelector(".gguide"), gf = svg.querySelector(".gfocus");
  gl.setAttribute("x1", p.x); gl.setAttribute("x2", p.x); gl.removeAttribute("hidden");
  gf.setAttribute("cx", p.x); gf.setAttribute("cy", p.y); gf.removeAttribute("hidden");
  const when = p.date ? new Date(+p.date.slice(0,4), +p.date.slice(5,7)-1, +p.date.slice(8,10)).toLocaleDateString(tr("en-US","es-US"), { month:"short", day:"numeric" }) : tr("What-if","Simulación");
  const what = p.titles.filter(Boolean); 
  tip.innerHTML = '<b>'+clubEsc(sgyPct(p.pct))+'</b> · '+clubEsc(when)+(what.length ? '<span>'+clubEsc(what.slice(0,2).join(", ")+(what.length>2?" +"+(what.length-2):""))+'</span>' : '');
  tip.hidden = false;
  const r = svg.getBoundingClientRect(), px = p.x / 320 * r.width;
  tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, px - tip.offsetWidth/2)) + "px";
}
function sgyChartHide(svg){
  const wrap = svg.parentNode; ["gguide","gfocus"].forEach(function(c){ const e=svg.querySelector("."+c); if(e) e.setAttribute("hidden",""); });
  const tip = wrap.querySelector(".gtip"); if(tip) tip.hidden = true; sgyChartI = -1;
}
function sgyChartAt(svg, clientX){
  const r = svg.getBoundingClientRect(), vx = (clientX - r.left) / r.width * 320;
  let best = 0; sgyChartPts.forEach(function(p,i){ if(Math.abs(p.x-vx) < Math.abs(sgyChartPts[best].x-vx)) best = i; });
  sgyChartShow(svg, best);
}
document.addEventListener("pointermove", function(ev){ const svg = ev.target.closest && ev.target.closest(".gchart"); if(svg) sgyChartAt(svg, ev.clientX); });
document.addEventListener("pointerdown", function(ev){ const svg = ev.target.closest && ev.target.closest(".gchart"); if(svg) sgyChartAt(svg, ev.clientX); });
document.addEventListener("pointerout", function(ev){ const svg = ev.target.closest && ev.target.closest(".gchart"); if(svg && ev.pointerType==="mouse" && !svg.contains(ev.relatedTarget)) sgyChartHide(svg); });
document.addEventListener("keydown", function(ev){
  const svg = ev.target.closest && ev.target.closest(".gchart"); if(!svg) return;
  if(ev.key==="ArrowRight" || ev.key==="ArrowLeft"){ ev.preventDefault(); sgyChartShow(svg, sgyChartI<0 ? sgyChartPts.length-1 : sgyChartI + (ev.key==="ArrowRight"?1:-1)); }
  else if(ev.key==="Home"){ ev.preventDefault(); sgyChartShow(svg, 0); } else if(ev.key==="End"){ ev.preventDefault(); sgyChartShow(svg, sgyChartPts.length-1); }
});
document.addEventListener("focusout", function(ev){ const svg = ev.target.closest && ev.target.closest(".gchart"); if(svg) sgyChartHide(svg); });
function sgyCatName(c, id){ const k=(c.categories||[]).find(function(x){ return x.id===id; }); return k ? k.title : ""; }
function sgyCourseHTML(c){
  const w = sgyWhatIf[c.sectionId] || (sgyWhatIf[c.sectionId] = { scores:{}, extra:[] });
  const on = GM.hasWhatIf(w), pr = GM.project(c, w), shown = on ? pr.pct : c.pct;
  const calc = GM.calc(c, w);
  let h = '<div class="gdhead"><div><h3 id="gradeTitle">'+clubEsc(c.course)+'</h3><p class="note">'+clubEsc([c.section, c.period].filter(Boolean).join(" · "))+'</p></div>'+
    '<div class="gdbig '+sgyGradeBand(shown)+'"><b>'+clubEsc(sgyPct(shown))+'</b><span>'+clubEsc(GM.letter(shown))+'</span></div></div>';
  const st = GM.standing(shown);
  if(st){
    const bits = [];
    if(st.up) bits.push(tr(st.up.gap+"% from "+(st.up.letter==="A"?"an ":"a ")+st.up.letter, st.up.gap+"% para "+st.up.letter));
    if(st.keep) bits.push(tr(st.keep.cushion+"% above the "+st.keep.letter+" cutoff", st.keep.cushion+"% sobre el corte de "+st.keep.letter));
    const ch = sgyChange(c);
    if(ch) bits.push(tr((ch.delta>0?"up ":"down ")+Math.abs(ch.delta)+"% since "+ch.since, (ch.delta>0?"subió ":"bajó ")+Math.abs(ch.delta)+"% desde "+ch.since));
    if(bits.length) h += '<p class="gdstand">'+clubEsc(bits.join(" · "))+'</p>';
  }
  if(on) h += '<p class="gdwhatif" role="status">'+clubEsc(tr("What-if: ","Simulación: ")+sgyPct(pr.pct)+" ("+(pr.delta>=0?"+":"")+pr.delta+") · "+tr("Schoology: ","Schoology: ")+sgyPct(c.pct))+
    ' <button type="button" class="linkbtn" data-gd="reset">'+clubEsc(tr("Reset","Restablecer"))+'</button></p>';
  else h += '<p class="note gdhint">'+clubEsc(tr("Change any score below, score upcoming work, or clear a score to leave it out, to see a what-if grade.","Cambia cualquier nota, califica tareas próximas o borra una nota para dejarla fuera, y verás una simulación."))+'</p>';
  h += sgyChart(GM.trend(c), on ? pr.pct : null);
  // Categories
  if(calc.weighted && calc.cats.length){
    h += '<h4 class="gdh">'+clubEsc(tr("Categories","Categorías"))+'</h4><ul class="gdcats">'+calc.cats.map(function(k){
      const v = k.pct==null ? null : Math.round(k.pct*10)/10;
      return '<li><span class="t">'+clubEsc(k.title)+' <small>'+clubEsc(k.weight+"%")+'</small></span><span class="gbar"><i class="'+sgyGradeBand(v)+'" style="width:'+Math.max(0,Math.min(100,v||0))+'%"></i></span><b>'+clubEsc(v==null?"–":v+"%")+'</b></li>';
    }).join("")+'</ul>';
  }
  // Final exam calculator
  const cur = shown, need = GM.needed(cur, sgyFinal.weight, sgyFinal.target);
  let ans = "";
  if(need==null) ans = tr("Enter how much the final is worth.","Escribe cuánto vale el examen final.");
  else if(need <= 0) ans = tr("You'll keep at least "+sgyFinal.target+"% even with a 0 on the final.","Mantendrás al menos "+sgyFinal.target+"% aunque saques 0 en el final.");
  else if(need > 100) ans = tr("You'd need "+need+"% on the final. A perfect 100% gets you "+GM.afterFinal(cur, sgyFinal.weight, 100)+"%.","Necesitarías "+need+"% en el final. Con 100% quedarías en "+GM.afterFinal(cur, sgyFinal.weight, 100)+"%.");
  else ans = tr("You need "+need+"% on the final.","Necesitas "+need+"% en el final.");
  h += '<h4 class="gdh">'+clubEsc(tr("Final exam calculator","Calculadora del examen final"))+'</h4><div class="gdfinal">'+
    '<label>'+clubEsc(tr("Final is worth","El final vale"))+' <input type="number" inputmode="decimal" min="1" max="99" step="1" id="gdFw" value="'+sgyFinal.weight+'"> %</label>'+
    '<label>'+clubEsc(tr("My goal for the class","Mi meta en la clase"))+' <input type="number" inputmode="decimal" min="0" max="120" step="0.5" id="gdFt" value="'+sgyFinal.target+'"> %</label>'+
    '<div class="chips gdtargets" role="group" aria-label="'+clubEsc(tr("Target grade","Meta"))+'">'+[["A",90],["B",80],["C",70]].map(function(t){ return '<button type="button" data-gdt="'+t[1]+'" aria-pressed="'+(sgyFinal.target===t[1])+'">'+t[0]+' ('+t[1]+'%)</button>'; }).join("")+'</div>'+
    '<p class="gdans" id="gdAns" role="status" aria-live="polite">'+clubEsc(ans)+'</p></div>';
  // Assignments with what-if inputs
  const row = function(a, kind){
    const o = w.scores[a.id], changed = o!==undefined;
    const val = changed ? (o==="drop" ? "" : o) : (kind==="up" ? "" : (a.missing ? 0 : (a.score==null?"":a.score)));
    const status = a.missing && !changed ? '<span class="tag low">'+clubEsc(tr("Missing","Sin entregar"))+'</span>' : a.excused ? '<span class="tag">'+clubEsc(tr("Excused","Justificado"))+'</span>' : kind==="up" ? '<span class="tag up">'+clubEsc(tr("Due ","Vence ")+a.due.slice(5).replace("-","/"))+'</span>' : '';
    const pct = changed && o!=="drop" && a.max ? Math.round(o/a.max*1000)/10 : (kind==="up" ? null : a.pct);
    let needTxt = "";
    if(kind==="up" && !changed && a.max){
      const nd = GM.neededOn(c, w, a.id, sgyFinal.target);
      needTxt = nd===null ? tr("Can't reach "+sgyFinal.target+"% with this one alone","No llegas a "+sgyFinal.target+"% solo con esta")
        : nd===0 ? tr("Any score keeps you at "+sgyFinal.target+"%+","Cualquier nota te mantiene en "+sgyFinal.target+"%+")
        : tr("Need "+nd+" / "+a.max+" ("+Math.round(nd/a.max*100)+"%) for "+sgyFinal.target+"%","Necesitas "+nd+" / "+a.max+" ("+Math.round(nd/a.max*100)+"%) para "+sgyFinal.target+"%");
    }
    return '<li class="'+(changed?'chg':'')+'"><span class="t">'+clubEsc(a.title)+' '+status+(a.cat?'<small>'+clubEsc(sgyCatName(c,a.cat))+'</small>':'')+(needTxt?'<small class="need">'+clubEsc(needTxt)+'</small>':'')+'</span>'+
      '<span class="sc"><input type="number" inputmode="decimal" step="any" min="0" data-gdi="'+clubEsc(a.id)+'" value="'+clubEsc(val)+'" placeholder="'+(kind==="up"?"?":"")+'" aria-label="'+clubEsc(a.title+" "+tr("score","nota"))+'"'+(a.max?'':' disabled')+'>'+
      '<span class="of">/ '+clubEsc(a.max==null?"–":a.max)+'</span>'+(pct!=null?'<small class="'+sgyGradeBand(pct)+'">'+pct+'%</small>':'')+
      (changed ? '<button type="button" class="linkbtn" data-gdu="'+clubEsc(a.id)+'" aria-label="'+clubEsc(tr("Undo","Deshacer")+" "+a.title)+'">↺</button>' : '')+'</span></li>';
  };
  if((c.upcoming||[]).length) h += '<h4 class="gdh">'+clubEsc(tr("Coming up","Próximamente"))+' <small>'+clubEsc(tr("· scores needed for your goal of "+sgyFinal.target+"%","· notas necesarias para tu meta de "+sgyFinal.target+"%"))+'</small></h4><ul class="gdwork">'+c.upcoming.map(function(a){ return row(a,"up"); }).join("")+'</ul>';
  h += '<h4 class="gdh">'+clubEsc(tr("Graded","Calificado"))+' <small>('+(c.work||[]).length+')</small></h4>';
  h += (c.work||[]).length ? '<ul class="gdwork">'+c.work.map(function(a){ return row(a,"done"); }).join("")+'</ul>' : '<p class="note">'+clubEsc(tr("Nothing graded yet.","Aún no hay calificaciones."))+'</p>';
  // Made-up assignments
  if(w.extra.length) h += '<h4 class="gdh">'+clubEsc(tr("What-if assignments","Tareas simuladas"))+'</h4><ul class="gdwork">'+w.extra.map(function(a,i){
    return '<li class="chg"><span class="t">'+clubEsc(a.title)+(a.cat?'<small>'+clubEsc(sgyCatName(c,a.cat))+'</small>':'')+'</span><span class="sc"><b>'+a.score+' / '+a.max+'</b><small class="'+sgyGradeBand(a.score/a.max*100)+'">'+Math.round(a.score/a.max*1000)/10+'%</small><button type="button" class="linkbtn" data-gdx="'+i+'" aria-label="'+clubEsc(tr("Remove","Quitar")+" "+a.title)+'">✕</button></span></li>';
  }).join("")+'</ul>';
  const cats = (c.categories||[]).filter(function(k){ return k.weight>0; });
  h += '<details class="gdadd"><summary>'+clubEsc(tr("+ Add a what-if assignment","+ Agregar una tarea simulada"))+'</summary><div class="gdaddf">'+
    '<label>'+clubEsc(tr("Name","Nombre"))+'<input type="text" id="gdAt" maxlength="60" placeholder="'+clubEsc(tr("Unit test","Examen"))+'"></label>'+
    '<label>'+clubEsc(tr("Score","Nota"))+'<input type="number" inputmode="decimal" step="any" min="0" id="gdAs" placeholder="45"></label>'+
    '<label>'+clubEsc(tr("Out of","De"))+'<input type="number" inputmode="decimal" step="any" min="1" id="gdAm" placeholder="50"></label>'+
    (cats.length ? '<label>'+clubEsc(tr("Category","Categoría"))+'<select id="gdAc">'+cats.map(function(k){ return '<option value="'+clubEsc(k.id)+'">'+clubEsc(k.title+" ("+k.weight+"%)")+'</option>'; }).join("")+'</select></label>' : '')+
    '<button type="button" class="btn primary" data-gd="add">'+clubEsc(tr("Add","Agregar"))+'</button></div></details>';
  h += '<p class="note">'+clubEsc(tr("What-if grades are estimates from your scores and category weights, and are not saved. Schoology's grade is the real one.",
    "Las simulaciones son estimaciones con tus notas y los pesos de cada categoría, y no se guardan. La calificación real es la de Schoology."))+'</p>';
  return h;
}
function sgyGradeDialog(){
  let d = document.getElementById("gradeDialog");
  if(!d){
    d = document.createElement("dialog"); d.id = "gradeDialog"; d.className = "gradedlg"; d.setAttribute("aria-labelledby","gradeTitle");
    d.innerHTML = '<button type="button" class="gdclose" data-gd="close" aria-label="'+clubEsc(tr("Close","Cerrar"))+'">✕</button><div id="gradeBody"></div>';
    document.body.appendChild(d);
    d.addEventListener("close", function(){ sgyGradeOpen = ""; renderSchoology(); });
  }
  return d;
}
function renderGradeDialog(){
  const c = sgyGrades().find(function(x){ return x.sectionId===sgyGradeOpen; });
  const d = document.getElementById("gradeDialog");
  if(!c || !d){ if(d && d.open) d.close(); return; }
  const body = document.getElementById("gradeBody");
  // Keep the caret in the box being typed in.
  const a = document.activeElement, id = a && body.contains(a) ? (a.id || (a.getAttribute("data-gdi") ? '[data-gdi="'+CSS.escape(a.getAttribute("data-gdi"))+'"]' : "")) : "";
  const caret = a && a.selectionStart!=null ? (function(){ try{ return a.selectionStart; }catch(e){ return null; } })() : null;
  const st = d.scrollTop;
  body.innerHTML = sgyCourseHTML(c);
  d.scrollTop = st;
  if(id){ const el = id.charAt(0)==="[" ? body.querySelector(id) : document.getElementById(id); if(el){ el.focus(); try{ if(caret!=null) el.setSelectionRange(caret,caret); }catch(e){} } }
}
function sgyOpenCourse(id){
  const c = sgyGrades().find(function(x){ return x.sectionId===id; }); if(!c || !GM) return;
  sgyGradeOpen = id; sgyMarkSeen(c);
  const d = sgyGradeDialog(); renderGradeDialog();
  if(!d.open) d.showModal();
  const t = document.getElementById("gradeTitle"); if(t){ t.setAttribute("tabindex","-1"); t.focus(); }
}
document.addEventListener("click", function(ev){
  const t = ev.target.closest && ev.target.closest("[data-sgyg],[data-gd],[data-gdu],[data-gdx],[data-gdt]"); if(!t) return;
  if(t.hasAttribute("data-sgyg")){ sgyOpenCourse(t.getAttribute("data-sgyg")); return; }
  const w = sgyWhatIf[sgyGradeOpen]; if(!w && !t.hasAttribute("data-gd")) return;
  if(t.hasAttribute("data-gdu")){ delete w.scores[t.getAttribute("data-gdu")]; renderGradeDialog(); return; }
  if(t.hasAttribute("data-gdx")){ w.extra.splice(+t.getAttribute("data-gdx"),1); renderGradeDialog(); return; }
  if(t.hasAttribute("data-gdt")){ sgyFinal.target = +t.getAttribute("data-gdt"); renderGradeDialog(); return; }
  const a = t.getAttribute("data-gd");
  if(a==="close"){ const d=document.getElementById("gradeDialog"); if(d) d.close(); }
  else if(a==="reset"){ sgyWhatIf[sgyGradeOpen] = { scores:{}, extra:[] }; renderGradeDialog(); }
  else if(a==="add"){
    const nm=document.getElementById("gdAt"), sc=document.getElementById("gdAs"), mx=document.getElementById("gdAm"), ct=document.getElementById("gdAc");
    const score=parseFloat(sc.value), max=parseFloat(mx.value);
    if(!(max>0)){ mx.focus(); return; }
    if(!(score>=0)){ sc.focus(); return; }
    w.extra.push({ title: (nm.value||"").trim().slice(0,60) || tr("What-if assignment","Tarea simulada"), score: score, max: max, cat: ct ? ct.value : "" });
    renderGradeDialog();
  }
});
document.addEventListener("input", function(ev){
  const el = ev.target; if(!el || !sgyGradeOpen) return;
  const w = sgyWhatIf[sgyGradeOpen]; if(!w) return;
  const c = sgyGrades().find(function(x){ return x.sectionId===sgyGradeOpen; }); if(!c) return;
  if(el.hasAttribute && el.hasAttribute("data-gdi")){
    const id = el.getAttribute("data-gdi"), v = el.value.trim(), n = parseFloat(v);
    const orig = (c.work||[]).find(function(a){ return a.id===id; });
    if(v===""){ if(orig) w.scores[id] = "drop"; else delete w.scores[id]; }
    else if(isFinite(n) && n>=0){ if(orig && !orig.missing && orig.score===n) delete w.scores[id]; else w.scores[id] = n; }
    else return;
    renderGradeDialog();
  } else if(el.id==="gdFw" || el.id==="gdFt"){
    const n = parseFloat(el.value); if(!isFinite(n)) return;
    if(el.id==="gdFw") sgyFinal.weight = Math.max(1, Math.min(99, n)); else sgyFinal.target = n;
    renderGradeDialog();
  }
});

/* ---------- Home: the next few things due ---------- */
function renderSgyHome(){
  const el = document.getElementById("sgyHome"); if(!el) return;
  let hidden = false; try{ hidden = localStorage.getItem(SGY_HIDE_INVITE)==="1"; }catch(e){}
  if(!sgyConnected()){
    if(hidden){ el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    el.innerHTML = sgyInviteHTML("home");
    return;
  }
  const list = sgyUpcoming(), soon = list.slice(0,4);
  let html = '<div class="sechead"><h2 id="h-sgyhome">'+clubEsc(tr("Coming up in Schoology","Próximamente en Schoology"))+'</h2><span class="rule" aria-hidden="true"></span></div>';
  if(sgy.dead) html += sgyDeadHTML();
  if(!soon.length) html += '<div class="card sgyempty"><p>'+clubEsc(tr("You're all caught up. Nothing is due in Schoology in the next 2 months.","Estás al día. No tienes nada pendiente en Schoology en los próximos 2 meses."))+'</p></div>';
  else{
    html += '<div class="sgylist">'+soon.map(function(e){ return sgyRow(e,true); }).join("")+'</div>';
    html += '<div class="btnrow"><a class="btn ghost" href="#schedule" data-nav="schedule" data-schedpane="sgy">'+
      clubEsc(list.length>soon.length ? tr("See all "+list.length+" on the Schedule tab","Ver los "+list.length+" en Horario") : tr("Open the Schedule tab","Abrir Horario"))+'</a></div>';
  }
  html += sgyGradesHTML(true);
  el.hidden = false;
  if(el.innerHTML !== html) el.innerHTML = html;
}

/* ---------- Schedule tab: the full list, grouped by day ---------- */
function renderSgySched(){
  const el = document.getElementById("sgySched"); if(!el) return;
  let head = '<h2 class="sr" id="h-sgysched">'+clubEsc(tr("Your Schoology calendar","Tu calendario de Schoology"))+'</h2>';
  const paneN = document.getElementById("sgyPaneN");
  if(!sgyConnected()){
    if(paneN) paneN.hidden = true;
    el.innerHTML = head + (sgyBusy && SGY_RETURN ? '<div class="card sgyempty" role="status"><p>'+clubEsc(tr("Loading your Schoology classes…","Cargando tus clases de Schoology…"))+'</p></div>' : sgyInviteHTML("sched"));
    return;
  }
  const all = sgyUpcoming();
  if(paneN){ paneN.hidden = !all.length; setText(paneN, String(all.length)); }
  const counts = {}; all.forEach(function(e){ counts[e.type]=(counts[e.type]||0)+1; });
  const types = ["assignment","quiz","discussion","event"].filter(function(t){ return counts[t]; });
  if(sgyFilter!=="all" && !counts[sgyFilter]) sgyFilter = "all";
  const q = sgyQuery.trim().toLowerCase();
  const shown = all.filter(function(e){
    return (sgyFilter==="all" || e.type===sgyFilter) && (!q || (e.title+" "+(e.desc||"")).toLowerCase().indexOf(q)>=0);
  });
  let html = head;
  if(sgy.dead) html += sgyDeadHTML();
  const gh = sgyGradesHTML(false);
  if(gh) html += gh + '<div class="sechead"><h3>'+clubEsc(tr("Coming up","Próximamente"))+'</h3><span class="rule" aria-hidden="true"></span></div>';
  if(all.length){
    html += '<div class="sgytools">';
    if(all.length > 8) html += '<input type="text" id="sgySearch" placeholder="'+clubEsc(tr("Search your Schoology items","Busca en tu Schoology"))+'" aria-label="'+clubEsc(tr("Search your Schoology items","Busca en tu Schoology"))+'" value="'+clubEsc(sgyQuery)+'">';
    if(types.length > 1){
      html += '<div class="chips" role="group" aria-label="'+clubEsc(tr("Show","Mostrar"))+'">'+
        '<button type="button" data-sgyf="all" aria-pressed="'+(sgyFilter==="all")+'">'+clubEsc(tr("All","Todo"))+' ('+all.length+')</button>'+
        types.map(function(t){ return '<button type="button" data-sgyf="'+t+'" aria-pressed="'+(sgyFilter===t)+'">'+clubEsc(sgyTypeName(t,2))+' ('+counts[t]+')</button>'; }).join("")+'</div>';
    }
    html += '</div>';
  }
  html += '<p class="note sgycount" role="status" aria-live="polite">'+clubEsc(
    !all.length ? tr("You're all caught up. Nothing is due in Schoology in the next 2 months.","Estás al día. No tienes nada pendiente en Schoology en los próximos 2 meses.")
    : shown.length===all.length ? tr(all.length+(all.length===1?" item":" items")+" in the next 2 months.",all.length+(all.length===1?" elemento":" elementos")+" en los próximos 2 meses.")
    : tr(shown.length+" of "+all.length+" items.",shown.length+" de "+all.length+" elementos."))+'</p>';
  if(all.length && !shown.length) html += '<div class="card sgyempty"><p>'+clubEsc(tr("Nothing matches that. Try another word or show All.","No hay coincidencias. Prueba otra palabra o elige Todo."))+'</p></div>';
  // Group by day; the first 7 days show at once, the rest behind "Show more".
  const groups = []; let cur = null;
  shown.forEach(function(e){ if(!cur || cur.key!==e.date){ cur={ key:e.date, items:[] }; groups.push(cur); } cur.items.push(e); });
  const limit = sgyShowAll || q ? groups.length : 7;
  groups.slice(0,limit).forEach(function(g){
    const lab = sgyDayLabel(g.key);
    html += '<div class="sgylist sgyday"><h3 class="sgydayh"><span>'+clubEsc(lab.main)+' <small>'+clubEsc(lab.sub)+'</small></span><span class="n">'+g.items.length+'</span></h3>'+
      g.items.map(function(e){ return sgyRow(e,false); }).join("")+'</div>';
  });
  if(groups.length > limit) html += '<button type="button" class="btn ghost" data-sgy="more">'+clubEsc(tr("Show "+(groups.length-limit)+" more days","Mostrar "+(groups.length-limit)+" días más"))+'</button>';
  const upd = Date.parse(sgy.fetchedAt||"");
  if(upd) html += '<p class="note"><button type="button" class="linkbtn" data-sgy="disconnect">'+clubEsc(tr("Disconnect Schoology","Desconectar Schoology"))+'</button></p>';
  // Keep the search box focused (and the caret in place) while typing.
  const active = document.activeElement && document.activeElement.id==="sgySearch";
  const caret = active ? document.activeElement.selectionStart : 0;
  el.innerHTML = html;
  if(active){ const s=document.getElementById("sgySearch"); if(s){ s.focus(); try{ s.setSelectionRange(caret,caret); }catch(e){} } }
}
function renderSchoology(){ try{ renderSgyHome(); renderSgySched(); }catch(e){} }

/* ---------- Step 2 inside the sign-in dialog ---------- */
function renderSgyStep(){
  const el = document.getElementById("sgyStep"); if(!el) return;
  if(!signedIn.email && !SGY_OAUTH){ el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  if(signedIn.email && !SGY_OAUTH && !isSchoolEmail(signedIn.email)){
    el.innerHTML = '<p class="note">'+clubEsc(tr("To connect Schoology, sign out and sign in with your @student.fuhsd.org account.","Para conectar Schoology, cierra sesión e inicia sesión con tu cuenta @student.fuhsd.org."))+'</p>';
    return;
  }
  if(sgyConnected() && !sgy.dead){
    const n = sgyUpcoming().length, g = (sgy.grades||[]).length;
    el.innerHTML = '<div class="sgyok"><b>'+clubEsc(tr("Schoology is connected","Schoology está conectado"))+'</b>'+
      '<span>'+clubEsc(tr(n+(n===1?" thing":" things")+" coming up in the next 2 months"+(g?" and grades for "+g+(g===1?" class":" classes"):"")+". They show on Home and on the Schedule tab.",
        n+(n===1?" cosa pendiente":" cosas pendientes")+" en los próximos 2 meses"+(g?" y calificaciones de "+g+(g===1?" clase":" clases"):"")+". Aparecen en Inicio y en Horario."))+'</span>'+
      '<button type="button" class="linkbtn" data-sgy="disconnect">'+clubEsc(tr("Disconnect Schoology","Desconectar Schoology"))+'</button></div>';
    return;
  }
  const keep = document.getElementById("sgyFeed") ? document.getElementById("sgyFeed").value : "";
  const canPaste = !!(navigator.clipboard && navigator.clipboard.readText);
  const oauth = SGY_OAUTH
    ? '<h4>'+clubEsc(tr("Your grades and assignments","Tus calificaciones y tareas"))+'</h4>'+
      '<p class="note">'+clubEsc(tr("Sign in with Schoology (your school Google account) and approve Firebird Hub. Your grades and everything due show up here on their own.",
        "Inicia sesión en Schoology (tu cuenta escolar de Google) y aprueba Firebird Hub. Tus calificaciones y tareas aparecen aquí solas."))+'</p>'+
      '<a class="btn primary sgygo" href="'+SGY_AUTH_URL+'" data-sgy="oauth">'+clubEsc(tr("Sign in with Schoology","Inicia sesión con Schoology"))+'</a>'+
      (sgyAuthMsg ? '<p class="sgymsg bad" role="status" aria-live="polite">'+clubEsc(sgyAuthMsg)+'</p>' : '')+
      '<p class="note">'+clubEsc(tr("Firebird Hub only reads your classes, assignments and grades to show them to you. Your Schoology sign-in is kept on this device in a locked form and ASB doesn't store your grades. Felipe can tell you what's due without sending any of it to an AI service. You can sign out any time.",
        "Firebird Hub solo lee tus clases, tareas y calificaciones para mostrártelas. Tu inicio de sesión de Schoology se guarda en este dispositivo de forma protegida y ASB no guarda tus calificaciones. Felipe puede decirte qué tienes pendiente sin enviar nada de eso a un servicio de IA. Puedes cerrar sesión cuando quieras."))+'</p>'+
      '<details class="sgyalt"'+(keep?' open':'')+'><summary>'+clubEsc(tr("Or paste your calendar link instead (assignments only)","O pega el enlace de tu calendario (solo tareas)"))+'</summary>'
    : '';
  el.innerHTML = oauth +
    '<h4>'+clubEsc(tr("Connect Schoology","Conectar Schoology"))+'</h4>'+
    '<ol class="sgysteps">'+
      '<li>'+clubEsc(tr("Open Schoology settings. You can also click the arrow next to your name at the top right of Schoology and choose Settings.",
        "Abre la configuración de Schoology. También puedes hacer clic en la flecha junto a tu nombre, arriba a la derecha en Schoology, y elegir Configuración."))+
        '<br><a class="btn ghost sgyopen" href="'+SGY_SETTINGS_URL+'" target="_blank" rel="noopener">'+clubEsc(tr("Open Schoology settings","Abrir configuración de Schoology"))+'</a></li>'+
      '<li>'+clubEsc(tr("Scroll down to Share your Schoology Calendar and click Enable. Copy the link under Use this iCal link.",
        "Baja hasta Share your Schoology Calendar y haz clic en Enable. Copia el enlace que aparece en Use this iCal link."))+'</li>'+
      '<li>'+clubEsc(tr("Paste it here.","Pégalo aquí."))+'</li>'+
    '</ol>'+
    '<div class="field'+(sgyStepMsg.bad?' bad':'')+'"><label for="sgyFeed">'+clubEsc(tr("Your Schoology calendar link","Tu enlace del calendario de Schoology"))+'</label>'+
      '<div class="sgypaste"><input type="text" id="sgyFeed" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="webcal://fuhsd.schoology.com/calendar/feed/ical/…" value="'+clubEsc(keep)+'"'+(sgyStepMsg.bad?' aria-invalid="true" aria-describedby="sgyMsg"':' aria-describedby="sgyMsg"')+'>'+
      (canPaste ? '<button type="button" class="btn ghost" data-sgy="paste">'+clubEsc(tr("Paste","Pegar"))+'</button>' : '')+'</div></div>'+
    '<button type="button" class="btn primary sgygo" data-sgy="connect"'+(sgyBusy?' disabled':'')+'>'+clubEsc(sgyBusy?tr("Connecting…","Conectando…"):tr("Connect Schoology","Conectar Schoology"))+'</button>'+
    '<p class="sgymsg'+(sgyStepMsg.bad?' bad':'')+'" id="sgyMsg" role="status" aria-live="polite">'+clubEsc(sgyStepMsg.text)+'</p>'+
    '<p class="note">'+clubEsc(tr("Your link stays on this device. Firebird Hub only uses it to read your Schoology calendar and never stores it anywhere else. If you ask Felipe about your assignments, the matching items are sent to Google's Gemini to write the answer.",
      "Tu enlace se queda en este dispositivo. Firebird Hub solo lo usa para leer tu calendario de Schoology y nunca lo guarda en otro lugar. Si le preguntas a Felipe por tus tareas, las tareas que coinciden se envían a Gemini de Google para escribir la respuesta."))+'</p>'+
    (SGY_OAUTH ? '</details>' : '');
}

function sgyOpenDialog(){
  const d = document.getElementById("signinDialog"); if(!d) return;
  sgyStepMsg = { bad:false, text:"" };
  refreshSigninDialog();
  if(!d.open) d.showModal();
  const f = document.getElementById("sgyFeed"); if(f) f.focus();
}
// Marks that this browser started "Sign in with Schoology" (auxclick: opened in a new tab).
["click","auxclick"].forEach(function(t){ document.addEventListener(t, function(ev){
  if(ev.target.closest && ev.target.closest('[data-sgy="oauth"]')){ try{ localStorage.setItem("fh_sgy_began", String(Date.now())); }catch(e){} }
}); });
document.addEventListener("click", function(ev){
  const b = ev.target.closest("[data-sgy],[data-sgyf]"); if(!b) return;
  const f = b.getAttribute("data-sgyf");
  if(f){ sgyFilter = f; keepFocus(document.getElementById("sgySched"), renderSgySched); return; }
  const a = b.getAttribute("data-sgy");
  if(a==="open") sgyOpenDialog();
  else if(a==="hide"){ try{ localStorage.setItem(SGY_HIDE_INVITE,"1"); }catch(e){} renderSgyHome(); const h=document.getElementById("h-events"); if(h){ h.setAttribute("tabindex","-1"); h.focus({preventScroll:true}); } }
  else if(a==="more"){ sgyShowAll = true; renderSgySched(); }
  else if(a==="connect"){ const i=document.getElementById("sgyFeed"); sgyConnect(i ? i.value : ""); }
  else if(a==="paste"){
    navigator.clipboard.readText().then(function(t){ const i=document.getElementById("sgyFeed"); if(i){ i.value = sgyClean(t); i.focus(); } })
      .catch(function(){ const i=document.getElementById("sgyFeed"); if(i) i.focus(); });
  }
  else if(a==="disconnect"){ sgyForget(); renderSchoology(); renderSgyStep(); }
});
document.addEventListener("input", function(ev){
  if(ev.target && ev.target.id==="sgySearch"){ sgyQuery = ev.target.value; renderSgySched(); }
});
document.addEventListener("keydown", function(ev){
  if(ev.key==="Enter" && ev.target && ev.target.id==="sgyFeed"){ ev.preventDefault(); sgyConnect(ev.target.value); }
});

// Signing in or out, or disconnecting Schoology, in another tab of the app applies here too.
window.addEventListener("storage", function(e){
  if(e.key===SIGNIN_KEY || e.key===null){
    const was = signedIn.email;
    signedIn.name = signedIn.email = signedIn.picture = "";
    _loadSignin();
    if(signedIn.email !== was){
      sgySeq++; sgyBusy=false; sgy=null; sgyFilter="all"; sgyQuery=""; sgyShowAll=false;
      if(was && window.resetFelipe) window.resetFelipe();
      sgyLoad();
    }
    applySignedInUI(); refreshSigninDialog(); renderSchoology();
  } else if(e.key===SGY_KEY){
    if(!e.newValue){ sgySeq++; sgyBusy=false; sgy=null; }
    else sgyLoad();
    renderSchoology(); renderSgyStep();
  }
});
async function sgyFinishOAuth(ret){
  setSchedPane("sgy");
  if(ret.error){
    sgyAuthMsg = (ret.error==="denied"
      ? tr("Schoology sign-in was cancelled. Try again when you're ready.","Se canceló el inicio de sesión en Schoology. Inténtalo de nuevo cuando quieras.")
      : ret.error==="setup"
      ? tr("Schoology sign-in isn't set up on the server yet. You can paste your calendar link for now.","El inicio de sesión con Schoology todavía no está listo en el servidor. Por ahora puedes pegar el enlace de tu calendario.")
      : tr("Schoology sign-in didn't finish. Please try again.","El inicio de sesión en Schoology no terminó. Inténtalo de nuevo."));
    refreshSigninDialog(); const d=document.getElementById("signinDialog"); if(d && !d.open) d.showModal();
    return;
  }
  sgyBusy = true; renderSchoology();
  const seq = sgySeq;
  const r = await sgyFetch({ token: ret.token, profile: true });
  if(seq !== sgySeq) return;
  sgyBusy = false;
  if(!r.items){
    renderSchoology();
    sgyAuthMsg = tr("We couldn't load your Schoology classes just now. Please try again in a minute.","No pudimos cargar tus clases de Schoology. Inténtalo de nuevo en un minuto.");
    refreshSigninDialog(); const d=document.getElementById("signinDialog"); if(d && !d.open) d.showModal();
    return;
  }
  // Schoology sign-in is a sign-in on its own: with no Google account yet, the app uses the
  // Schoology profile (school email if Schoology has one).
  const p = r.profile || {};
  if(!signedIn.email){
    signedIn.name = p.name || ""; signedIn.picture = "";
    signedIn.email = /@(student\.)?fuhsd\.org$/i.test(p.email||"") ? p.email : "schoology:" + String(p.uid||"0").replace(/\D/g,"");
    _saveSignin();
  } else if(!signedIn.name && p.name){ signedIn.name = p.name; _saveSignin(); }
  sgyTrackGrades(r.grades);
  sgy = { email: signedIn.email, token: ret.token, items: r.items, grades: r.grades || [], fetchedAt: r.fetchedAt || new Date().toISOString(), dead:false };
  sgySave(); sgyLastTry = Date.now(); sgyStepMsg = { bad:false, text:"" }; sgyAuthMsg = "";
  try{ localStorage.removeItem(SGY_HIDE_INVITE); }catch(e){}
  applySignedInUI(); refreshSigninDialog(); renderSchoology();
}
_loadSignin(); sgyLoad(); applySignedInUI(); initGoogleSignin(); renderSchoology();
if(SGY_RETURN) sgyFinishOAuth(SGY_RETURN); else sgyRefresh(false);
sgyCheckReady();

/* =====================================================
   Home hero: a greeting with the student's first name (from Google sign-in), today's date,
   and the current Sunnyvale weather from Open-Meteo (free, no key). The last good weather is
   kept and shown at any age; if it has never loaded, the line stays hidden. No error text.
===================================================== */
var HELLO_SEEN_KEY = "fh_seen_v1";
var helloReturning = (function(){ try{ var v=localStorage.getItem(HELLO_SEEN_KEY); if(!v) localStorage.setItem(HELLO_SEEN_KEY, new Date().toISOString().slice(0,10)); return !!v; }catch(e){ return false; } })();
function renderHello(){
  var h=document.getElementById("heroHello"); if(!h) return;
  var first=(signedIn && signedIn.name ? String(signedIn.name).trim().split(/\s+/)[0] : "") || "Firebird";
  var lead = helloReturning ? tr("Welcome back, ","Hola de nuevo, ") : tr("Welcome, ","Hola, ");
  var d=document.getElementById("heroDate");
  if(d){ try{ setText(d, new Date().toLocaleDateString(fhLang==="es"?"es-US":"en-US", { weekday:"long", month:"long", day:"numeric", timeZone:"America/Los_Angeles" })); }catch(e){} }
  if(h.dataset.hello===lead+first) return;
  h.dataset.hello=lead+first;
  h.textContent=""; h.appendChild(document.createTextNode(lead));
  var hl=document.createElement("span"); hl.className="hl"; hl.setAttribute("data-noi18n",""); hl.textContent=first; h.appendChild(hl);
  renderWeather();
}
var WX_KEY="fh_weather_v1", WX_MAX_AGE=15*60*1000, wx=null, wxBusy=false;
try{ wx=JSON.parse(localStorage.getItem(WX_KEY)||"null"); }catch(e){ wx=null; }
var WX_ICONS={
  sun:'<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  moon:'<path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z"/>',
  partly:'<path d="M8.5 3.5v1.6M3.6 8.4h1.6M5 5l1.1 1.1M12 5l-1.1 1.1"/><path d="M5.6 11.2a3.6 3.6 0 0 1 6.3-2.9"/><path d="M8 20h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.4 12 4 4 0 0 0 8 20Z"/>',
  cloud:'<path d="M7 19h10.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6-1.4A4.7 4.7 0 0 0 7 19Z"/>',
  fog:'<path d="M7 13h10.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.4 5 4 4 0 0 0 7 13Z"/><path d="M4 17h16M6 20.5h12"/>',
  rain:'<path d="M7 15h10.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.4 7 4 4 0 0 0 7 15Z"/><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5"/>',
  snow:'<path d="M7 15h10.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.4 7 4 4 0 0 0 7 15Z"/><path d="M8 19h.01M12 20.5h.01M16 19h.01"/>',
  storm:'<path d="M7 15h10.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.4 7 4 4 0 0 0 7 15Z"/><path d="m12.5 15-2 3.5h3l-2 3.5"/>'
};
function wxKind(code, day){
  code=+code;
  if(code===0) return { i: day?"sun":"moon", en:"Clear", es:"Despejado" };
  if(code===1) return { i: day?"sun":"moon", en:"Mostly clear", es:"Mayormente despejado" };
  if(code===2) return { i:"partly", en:"Partly cloudy", es:"Parcialmente nublado" };
  if(code===3) return { i:"cloud", en:"Cloudy", es:"Nublado" };
  if(code===45||code===48) return { i:"fog", en:"Foggy", es:"Con niebla" };
  if(code>=51&&code<=57) return { i:"rain", en:"Drizzle", es:"Llovizna" };
  if((code>=61&&code<=67)||(code>=80&&code<=82)) return { i:"rain", en: code>=80?"Showers":"Rain", es: code>=80?"Chubascos":"Lluvia" };
  if((code>=71&&code<=77)||code===85||code===86) return { i:"snow", en:"Snow", es:"Nieve" };
  if(code>=95) return { i:"storm", en:"Thunderstorms", es:"Tormentas" };
  return { i:"cloud", en:"Cloudy", es:"Nublado" };
}
function renderWeather(){
  var el=document.getElementById("wxLine"); if(!el) return;
  if(!wx || typeof wx.t!=="number"){ el.hidden=true; return; }
  var k=wxKind(wx.code, wx.day), t=Math.round(wx.t);
  var hilo=(typeof wx.hi==="number" && typeof wx.lo==="number") ? tr(" High "+Math.round(wx.hi)+"°, low "+Math.round(wx.lo)+"°."," Máxima "+Math.round(wx.hi)+"°, mínima "+Math.round(wx.lo)+"°.") : "";
  var html='<span class="wxico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+WX_ICONS[k.i]+'</svg></span>'+
    '<span class="wxtxt"><b>'+t+'°F</b> '+clubEsc(tr(k.en+" in Sunnyvale.", k.es+" en Sunnyvale."))+'<span class="wxhl">'+clubEsc(hilo)+'</span></span>';
  if(el.dataset.html!==html){ el.dataset.html=html; el.innerHTML=html; }
  el.hidden=false;
}
function loadWeather(force){
  if(wxBusy) return;
  if(!force && wx && Date.now()-(wx.at||0) < WX_MAX_AGE){ renderWeather(); return; }
  wxBusy=true;
  var ctrl = typeof AbortController!=="undefined" ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 8000) : null;
  fetch("https://api.open-meteo.com/v1/forecast?latitude=37.3688&longitude=-122.0363&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=America%2FLos_Angeles&forecast_days=1", { signal: ctrl?ctrl.signal:undefined })
    .then(function(r){ if(!r.ok) throw new Error("wx"); return r.json(); })
    .then(function(d){
      var c=d && d.current; if(!c || typeof c.temperature_2m!=="number") throw new Error("wx");
      wx={ t:c.temperature_2m, code:c.weather_code, day:c.is_day!==0,
           hi: d.daily && d.daily.temperature_2m_max ? d.daily.temperature_2m_max[0] : null,
           lo: d.daily && d.daily.temperature_2m_min ? d.daily.temperature_2m_min[0] : null, at:Date.now() };
      try{ localStorage.setItem(WX_KEY, JSON.stringify(wx)); }catch(e){}
      renderWeather();
    })
    .catch(function(){ renderWeather(); }) // keep the last good weather, or stay hidden
    .then(function(){ wxBusy=false; if(timer) clearTimeout(timer); });
}
document.addEventListener("visibilitychange", function(){ if(!document.hidden) loadWeather(false); });
setInterval(function(){ if(!document.hidden) loadWeather(false); }, 5*60*1000);
/* All dialogs: a tap on the dim area outside closes it, the same as Escape or Close. Both the press
   and the release must be outside (a drag that selects text and ends outside doesn't count), and not
   within DIALOG_GRACE of the dialog opening or changing (the second tap of a double tap). */
const DIALOG_GRACE = 700;
function dialogTouched(d){ if(d) d._changedAt = Date.now(); }
document.querySelectorAll("dialog").forEach(function(d){
  let pressedOutside = false;
  const outside = function(e){ if(e.target!==d) return false; const r=d.getBoundingClientRect(); return e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom; };
  if(typeof MutationObserver!=="undefined") new MutationObserver(function(){ if(d.open) dialogTouched(d); }).observe(d, { attributes:true, attributeFilter:["open"] });
  d.addEventListener("pointerdown", function(e){ pressedOutside = outside(e); });
  d.addEventListener("click", function(e){
    const ok = pressedOutside && outside(e) && Math.abs(Date.now()-(d._changedAt||0)) > DIALOG_GRACE;
    pressedOutside = false;
    if(ok) d.close();
  });
});
renderHello(); loadWeather(false);


/* =====================================================
   Spirit scoreboard — live pull from the Google Sheet
===================================================== */
function parseSheetRows(text){
  const rows=[]; let row=[],cell="",q=false;
  for(let i=0;i<text.length;i++){ const c=text[i];
    if(q){ if(c==='"'&&text[i+1]==='"'){cell+='"';i++;} else if(c==='"')q=false; else cell+=c; }
    else if(c==='"')q=true;
    else if(c===",")
      {row.push(cell);cell="";}
    else if(c==="\n"||c==="\r"){ if(c==="\r"&&text[i+1]==="\n")i++; row.push(cell);rows.push(row);row=[];cell=""; }
    else cell+=c;
  }
  if(cell.length||row.length){row.push(cell);rows.push(row);}
  return rows;
}
const CLSVAR = { "Seniors":"--cls-sr","Juniors":"--cls-jr","Sophomores":"--cls-so","Freshmen":"--cls-fr" };
const CLS_ES = { "Seniors":"Cuarto año","Juniors":"Tercer año","Sophomores":"Segundo año","Freshmen":"Primer año" };
// No made-up numbers: the board paints the last good standings saved on this device, or
// skeleton bars until the sheet answers. If it never does, a calm note takes their place.
const SPIRIT_CACHE_KEY = "fh_spirit_v1";
let spiritStandings = null, spiritFailed = false;
try{
  const c = JSON.parse(localStorage.getItem(SPIRIT_CACHE_KEY)||"null");
  const ok = c && Array.isArray(c.standings) ? c.standings.filter(function(x){ return x && typeof x.cls==="string" && typeof x.pts==="number" && isFinite(x.pts); }) : [];
  if(ok.length) spiritStandings = ok;
}catch(e){}
let prevLeaderCls = null;
function confettiBurst(el){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors=["#8F1106","#FFC91F","#2A6F4E","#3B5BA5"];
  for(let i=0;i<16;i++){ const p=document.createElement("span"); p.className="confetti";
    p.style.setProperty("--x",(Math.random()*160-80)+"px"); p.style.setProperty("--r",(Math.random()*360)+"deg");
    p.style.background=colors[i%4]; p.style.left=(20+Math.random()*60)+"%"; el.appendChild(p);
    setTimeout(function(){ p.remove(); },1100); }
}
/* Compact standings strip: always visible at the top of Spirit; the bar race opens under it. */
const RANK_EN = ["1st","2nd","3rd","4th"], RANK_ES = ["1.º","2.º","3.º","4.º"];
// Classes with the same points share a rank.
function rankAt(list, i){ while(i>0 && list[i-1].pts===list[i].pts) i--; return i; }
function renderMiniBoard(){
  const box=document.getElementById("miniBoard");
  if(!box) return;
  if(!spiritStandings || !spiritStandings.length){
    if(spiritFailed){ box.removeAttribute("aria-busy"); box.innerHTML='<p class="mininote">'+tr("Standings will show here soon.","La clasificación aparecerá aquí pronto.")+'</p>'; }
    else { box.setAttribute("aria-busy","true"); box.innerHTML='<p class="sr">'+tr("Loading the standings…","Cargando la clasificación…")+'</p>'+'<div class="mcell skel" aria-hidden="true"><span class="skl w60"></span><span class="skl w40" style="height:20px"></span></div>'.repeat(4); }
    return;
  }
  box.removeAttribute("aria-busy");
  const list=spiritStandings.slice().sort(function(a,b){ return b.pts-a.pts; });
  const max=Math.max(1, list[0].pts);
  box.innerHTML=list.map(function(s,i){
    const cvar=CLSVAR[s.cls]||"--cardinal";
    return '<div class="mcell'+(i===0?" lead":"")+'" style="--c:var('+cvar+')">'+
      '<span class="mrank">'+tr(RANK_EN[rankAt(list,i)]||"",RANK_ES[rankAt(list,i)]||"")+'</span>'+
      '<span class="mcls">'+clubEsc(tr(s.cls, CLS_ES[s.cls]||s.cls))+'</span>'+
      '<span class="mpts">'+s.pts+'</span>'+
      '<span class="mtrack" aria-hidden="true"><span style="width:'+Math.round(s.pts/max*100)+'%"></span></span>'+
    '</div>';
  }).join("");
}
(function(){
  const t=document.getElementById("raceToggle"), box=document.getElementById("barRace");
  if(!t || !box) return;
  t.addEventListener("click", function(){
    const open = box.hidden;
    box.hidden = !open;
    t.setAttribute("aria-expanded", String(open));
    t.textContent = open ? "Hide chart" : "Show chart"; // the i18n observer swaps in Spanish
    if(open){ // replay the bars growing in
      box.querySelectorAll(".bfill").forEach(function(f){ f.style.width="0"; });
      requestAnimationFrame(function(){ requestAnimationFrame(function(){ box.querySelectorAll(".bfill").forEach(function(f){ f.style.width=f.dataset.w+"%"; }); }); });
    }
  });
})();
function renderBarRace(){
  renderMiniBoard();
  const box=document.getElementById("barRace");
  if(!box) return;
  if(!spiritStandings || !spiritStandings.length){
    if(spiritFailed){
      box.removeAttribute("aria-busy");
      box.innerHTML=""; // the strip above already says they will show here soon
    } else {
      box.setAttribute("aria-busy","true");
      box.innerHTML='<p class="sr">'+tr("Loading the standings…","Cargando la clasificación…")+'</p>'+
        '<div class="brow skel" aria-hidden="true"><div class="binfo"><span class="skl w40"></span><span class="skl bskl-pts"></span></div><div class="btrack"><span class="skl bskl-fill"></span></div></div>'.repeat(4);
    }
    return;
  }
  box.removeAttribute("aria-busy");
  const list=spiritStandings.slice().sort(function(a,b){ return b.pts-a.pts; });
  const max=Math.max(1, list[0].pts), leader=list[0];
  box.innerHTML=list.map(function(s,i){
    const lead = list[1] && list[0].pts>list[1].pts ? list[0].pts-list[1].pts : 0;
    const tied = list[1] && s.pts===leader.pts && list[0].pts===list[1].pts;
    const gap = tied ? tr("Tied for first","Empate en primer lugar") : i===0
      ? (lead ? tr("Leading by "+lead,"Adelante por "+lead) : tr("Leading","Adelante"))
      : tr((leader.pts-s.pts)+" behind","A "+(leader.pts-s.pts)+" puntos");
    const cvar=CLSVAR[s.cls]||"--cardinal";
    return '<div class="brow'+(i===0?" lead":"")+'" style="--c:var('+cvar+')">'+
      '<div class="binfo"><span class="bcls">'+clubEsc(tr(s.cls, CLS_ES[s.cls]||s.cls))+(i===0 && !tied?' <span class="crown">'+tr("Projected winner","Ganador proyectado")+'</span>':'')+'</span><span class="bpts">'+s.pts+'</span></div>'+
      '<div class="btrack"><div class="bfill" data-w="'+Math.round(s.pts/max*100)+'"></div></div>'+
      '<div class="bgap">'+gap+'</div>'+
    '</div>';
  }).join("");
  requestAnimationFrame(function(){ box.querySelectorAll(".bfill").forEach(function(f){ f.style.width=f.dataset.w+"%"; }); });
  if(prevLeaderCls && prevLeaderCls!==leader.cls){ const L=box.querySelector(".brow.lead"); if(L){ L.classList.add("flash"); confettiBurst(L); } }
  prevLeaderCls=leader.cls;
}
let scoreboardPainted = false;
async function syncScoreboard(){
  if(!scoreboardPainted){ scoreboardPainted = true; renderBarRace(); } // later refreshes re-render only on a change
  try{
    const rows=parseSheetRows(await fetchCsv(SPIRIT_SHEET, 10000));
    const GRADES=["Seniors","Juniors","Sophomores","Freshmen"];
    const standings=GRADES.map(function(label){
      const r=rows.find(function(x){ return (x[0]||"").trim().toLowerCase()===label.toLowerCase(); });
      if(!r) return null;
      const pts=r.slice(1).reduce(function(sum,c){ const n=Number(String(c).replace(/[^\d.-]/g,"")); return sum+(Number.isFinite(n)?n:0); },0);
      return {cls:label, pts:Math.round(pts*100)/100};
    }).filter(Boolean);
    if(!standings.length) throw new Error("no classes in the Spirit Points tab");
    spiritFailed = false;
    try{ localStorage.setItem(SPIRIT_CACHE_KEY, JSON.stringify({ t:Date.now(), standings:standings })); }catch(e){}
    if(JSON.stringify(standings)!==JSON.stringify(spiritStandings)){ spiritStandings=standings; renderBarRace(); }
  }catch(e){
    // Offline or blocked: keep the last good standings. With none, swap the skeleton for a calm note.
    if(!spiritStandings && !spiritFailed){ spiritFailed = true; renderBarRace(); }
  }
}

/* =====================================================
   Boot
===================================================== */
/* Home "right now" chip — what period it is, at a glance */
function tickNowChip(){
  const chip = document.getElementById("nowChip");
  const sched = todaySchedule();
  if(!sched || !sched.rows.length){ chip.hidden = true; return; }
  const nowMin = nowMinPST();
  const cur = sched.rows.find(r=> !/staff only/i.test(r[0]) && nowMin>=toMin(r[1]) && nowMin<toMin(r[2]));
  if(cur){ setText(chip, tr("Now: ","Ahora: ")+periodName(cur[0])+tr(" · ends "," · termina a las ")+cur[2]); chip.hidden = false; }
  else chip.hidden = true;
}

renderClubs();
try{ renderClubDates(); }catch(e){}
initSchedule();
renderToday();
renderSpiritWear();
syncScoreboard();
syncClubs();
renderEvents();
syncEventsSheet();
tickClock(); tickCountdown(); tickNowChip();
// A new day in an app left open (the normal case for the installed app): redraw everything that
// depends on today's date, then refetch.
let lastDay = todayKeyPST();
function dayChanged(){
  try{ renderHello(); renderEvents(); renderSports(); renderSchoology(); renderClubDates(); renderSpiritWear(); if(pickedDay==="auto") renderToday(); }catch(e){}
  if(document.visibilityState==="visible") refreshLive();
}
let lastMin = nowPST().getMinutes();
setInterval(()=>{
  tickClock(); tickCountdown();
  const m = nowPST().getMinutes();
  if(m!==lastMin){ const t = todayKeyPST(); if(t!==lastDay){ lastDay = t; dayChanged(); } }
  if(m!==lastMin){ lastMin=m; tickNowChip(); if(pickedDay==="auto") renderToday(); applyAnnouncements(); }
}, 1000);
// Keep live data current while the app is open: refetch when it comes back to the
// screen (if the last refresh is over a minute old) and every 2 minutes while visible.
// These all hit the website's CDN, not Apps Script directly.
let lastLiveRefresh = Date.now();
function refreshLive(){ lastLiveRefresh = Date.now(); syncEventsSheet(); syncScoreboard(); loadSports(true); syncAnnouncements(); if(!clubsOk) syncClubs(); sgyRefresh(false); }
document.addEventListener("visibilitychange", function(){
  if(document.visibilityState==="visible" && Date.now()-lastLiveRefresh > 60000) refreshLive();
});
setInterval(function(){ if(document.visibilityState==="visible") refreshLive(); }, 2*60*1000);
/* =====================================================
   #9 Announcements — priority banner + modal (ASB-editable seed).
   priority: "high" => modal (once per session); "med"/"low" => top banner.
   Dismissable; dismissal holds for the session. */
const ANNOUNCEMENTS = [
  { id:"welcome-2627", title:"Welcome back, Firebirds!", body:"Tap around for events, the bell schedule, spirit points, and clubs.", link:"", priority:"low", start:"2026-08-20", end:"2026-09-15", audience:"all" }
  // { id:"homecoming", title:"Homecoming is coming!", body:"Get your tickets before Friday.", link:"", priority:"high", start:"2026-10-20", end:"2026-10-31", audience:"all" }
];
const announceDismissed = new Set();
let announceShown = false;
function anPrio(p){ return p==="high"?3:(p==="med"||p==="medium")?2:1; }
function activeAnnounce(){
  const now = nowPST();
  return ANNOUNCEMENTS.filter(function(a){
    if(!a.id || announceDismissed.has(a.id)) return false;
    const st = a.start?parseEvDate(a.start,false):null, en = a.end?parseEvDate(a.end,true):null;
    if(st && now < st) return false;
    if(en && now > en) return false;
    return true;
  }).sort(function(a,b){ return anPrio(b.priority)-anPrio(a.priority); });
}
function renderAnnounce(){
  const list = activeAnnounce(); if(!list.length) return;
  const a = list[0];
  if(a.priority==="high" && !announceShown){ announceShown = true; showAnnounceModal(a); return; }
  showAnnounceBanner(a);
}
function anLink(a){ return /^https?:\/\//.test(a.link||"") ? '<a class="btn gold" href="'+clubEsc(a.link)+'" target="_blank" rel="noopener">Learn more</a>' : ""; }
function showAnnounceBanner(a){
  const b = document.getElementById("announceBanner"); if(!b) return;
  b.innerHTML = '<div class="announce-in"><span class="announce-dot" aria-hidden="true"></span>'+
    '<div class="announce-copy"><b>'+clubEsc(a.title)+'</b>'+(a.body?' <span>'+clubEsc(a.body)+'</span>':"")+'</div>'+
    anLink(a)+'<button type="button" class="announce-x" aria-label="Dismiss announcement">&times;</button></div>';
  b.hidden = false;
  b.querySelector(".announce-x").onclick = function(){ announceDismissed.add(a.id); b.hidden = true; b.innerHTML=""; renderAnnounce(); };
}
function showAnnounceModal(a){
  const d = document.getElementById("announceDialog"); if(!d){ showAnnounceBanner(a); return; }
  d.querySelector("#anTitle").textContent = a.title;
  d.querySelector("#anBody").textContent = a.body||"";
  const foot = d.querySelector("#anFoot"); foot.innerHTML = anLink(a)+'<button type="button" class="btn primary" id="anClose">Got it</button>';
  foot.querySelector("#anClose").onclick = function(){ announceDismissed.add(a.id); d.close(); };
  d.querySelector("#anDismiss").onclick = function(){ announceDismissed.add(a.id); d.close(); };
  if(!d.open) d.showModal();
}

/* =====================================================
   #7 FTV morning announcement summaries — home card + archive. Newest first. */
const FTV_FEED = [
  // { date:"2026-09-02", bullets:["Rally Friday during Tutorial","Club Rush in the quad"], full:"Full text." }
];
function ftvDateLabel(d){ const m=String(d).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(!m) return d; const MO=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]; return tr(MO[+m[2]-1]+" "+(+m[3]), (+m[3])+" de "+MO_ES[+m[2]-1]+"."); }
function renderFTV(){
  const card = document.getElementById("ftvCard"); if(!card) return;
  if(!FTV_FEED.length){
    card.hidden = false;
    card.innerHTML = '<div class="sechead"><h2 id="h-ftv">FTV morning announcements</h2><span class="rule" aria-hidden="true"></span></div>'+
      '<div class="card"><p class="note" style="margin:0">Today&rsquo;s FTV recap will show here once ASB posts it.</p></div>';
    return;
  }
  const t = FTV_FEED[0];
  const bullets = (t.bullets||[]).map(function(x){ return '<li>'+clubEsc(x)+'</li>'; }).join("");
  const rest = FTV_FEED.slice(1,15).map(function(d){
    const bl = (d.bullets||[]).map(function(x){ return '<li>'+clubEsc(x)+'</li>'; }).join("");
    return '<details class="ftv-day"><summary>'+ftvDateLabel(d.date)+'</summary><ul>'+bl+'</ul></details>';
  }).join("");
  card.hidden = false;
  card.innerHTML = '<div class="sechead"><h2 id="h-ftv">FTV morning announcements</h2><span class="rule" aria-hidden="true"></span></div>'+
    '<div class="card ftv-today"><p class="ftv-date">'+ftvDateLabel(t.date)+'</p><ul class="ftv-bullets">'+bullets+'</ul>'+
    (rest?'<details class="ftv-archive"><summary>Past days</summary>'+rest+'</details>':"")+'</div>';
}

/* =====================================================
   #3 Motion mode — revertable. OFF by default keeps the current look. */
let motionOn = false;
function initMotion(){
  const btn = document.getElementById("motionToggle");
  if(btn) btn.addEventListener("click", function(){ setMotion(!motionOn); });
  var saved=false; try{ saved = localStorage.getItem("fhMotion")==="1"; }catch(e){}
  setMotion(saved);
}
function setMotion(on){
  motionOn = on;
  document.body.classList.toggle("motion", on);
  try{ localStorage.setItem("fhMotion", on ? "1" : "0"); }catch(e){}
  var b1 = document.getElementById("motionToggle");
  if(b1){ b1.setAttribute("aria-pressed", String(on)); b1.textContent = on ? "Motion mode: On" : "Motion mode: Off"; }
  var b2 = document.getElementById("motionToggle2");
  if(b2){ b2.setAttribute("aria-pressed", String(on)); b2.textContent = on ? "On" : "Off"; }
  if(on) observeReveals();
}
function observeReveals(){
  if(!motionOn || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const els = document.querySelectorAll("body.motion .ticket:not(.in), body.motion .reveal:not(.in)");
  if(!("IntersectionObserver" in window)){ els.forEach(function(el){ el.classList.add("in"); }); return; }
  const io = new IntersectionObserver(function(es){ es.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add("in"); io.unobserve(en.target); } }); }, { threshold:0.1 });
  els.forEach(function(el){ io.observe(el); });
}

const boot = parseHash();
if(boot.view==="give") fillGive(boot.params);
show(boot.view || "home", false);
renderAnnounce();
renderFTV();
applyAnnouncements(); // the saved copy, if there is one
syncAnnouncements();
initMotion();
loadSports(); /* preload sports */

// Fire Bucks off: hide the Firebird Card section in More (code kept in the repo).
if(!FEATURES.fireBucks){
  const fbSection = document.querySelector('section[aria-labelledby="h-card"]');
  if(fbSection) fbSection.hidden = true;
}

/* =====================================================
   Settings + Language (EN/ES) — saved per device
===================================================== */
var I18N_EN_ES = {
  "One dress-up submission per student per day.":"Un envío de vestimenta por estudiante por día.",
  // v61 review fixes (2026-11-20)
  "Ask":"Pregúntale","ASB links":"Enlaces de ASB","Pick one":"Elige una","Back":"Atrás","See my matches":"Ver mis clubes",
  // v52 compact layout (2026-11-16)
  "What are you most into?":"¿Qué es lo que más te gusta?","Pick any that fit":"Elige todas las que te queden",
  "Science, tech & building":"Ciencia, tecnología y construir cosas","Art, music & performing":"Arte, música y actuación","Culture, identity & language":"Cultura, identidad e idioma",
  "Service & giving back":"Servicio y ayudar a los demás","Business, debate & academics":"Negocios, debate y estudios","Sports & games":"Deportes y juegos",
  "How do you like to get involved?":"¿Cómo te gusta participar?","Hands-on projects":"Proyectos prácticos","With a team or community":"Con un equipo o una comunidad","Competing & achieving":"Competir y lograr metas",
  "Pick your energy":"Elige tu energía","Social & group":"Social y en grupo","Focused & solo":"Concentrado y por tu cuenta",
  "Your main goal?":"¿Cuál es tu meta principal?","Meet new people":"Conocer gente nueva","Build a skill":"Desarrollar una habilidad","Give back":"Ayudar a los demás","Just have fun":"Divertirme",
  "Next":"Siguiente","Your top matches":"Tus mejores opciones","Retake":"Repetir","Browse all clubs":"Ver todos los clubes","No strong match yet. Try browsing all clubs.":"Todavía no hay una opción clara. Prueba a ver todos los clubes.",
  "Assignments":"Tareas","Special":"Especial","Show chart":"Ver gráfica","Hide chart":"Ocultar gráfica","Choose…":"Elige…",
  "Official 2026–27 FHS bell schedule. For the exact dates of a special week, trust the announcements.":"Horario oficial de FHS 2026–27. Para las fechas exactas de una semana especial, consulta los anuncios.",
  "Your ID is used only to prevent duplicate submissions.":"Tu ID solo se usa para evitar envíos duplicados.",
  "Dress up on a spirit day (submit a photo above)":"Vístete según el día de espíritu (envía una foto arriba)",
  "Club info":"Información de clubes","Key dates & events":"Fechas y eventos clave","Start or run a club":"Crear o dirigir un club",
  "Strikes:":"Faltas:","strike 1 is a warning, strike 2 is a meeting with you and your advisor, and strike 3 means the club is disbanded. You can appeal a strike within the same school year.":"la falta 1 es una advertencia, la falta 2 es una reunión contigo y tu asesor, y con la falta 3 el club se disuelve. Puedes apelar una falta dentro del mismo año escolar.",
  "Contact & links":"Contacto y enlaces","@fremontclubs on Instagram, for the latest club news":"@fremontclubs en Instagram, con las últimas noticias de clubes",
  "The full official clubs list":"La lista oficial completa de clubes","Handbook and tracker on the ASB site":"Manual y registro en el sitio de ASB",
  "Monthly check-in due, 11:59 PM":"Vence la revisión mensual, 11:59 PM","Add your name.":"Escribe tu nombre.",
  "Multicultural Fair sign-up form":"Formulario de inscripción a la Feria Multicultural",
  "The fall club fair on the quad at lunch. Meet the clubs and sign up in person.":"La feria de clubes de otoño en el patio a la hora del almuerzo. Conoce los clubes e inscríbete en persona.",
  "Lunch, between the A and B buildings. Share your culture and recruit for your club.":"Almuerzo, entre los edificios A y B. Comparte tu cultura y recluta para tu club.",
  "Team trivia in the evening, hosted by the Clubs Commission.":"Trivia por equipos en la noche, organizada por la Comisión de Clubes.",
  "Clubs sell food on the quad at lunch.":"Los clubes venden comida en el patio a la hora del almuerzo.",
  "Email the club":"Escribe al club","Sep":"Sep","Oct":"Oct",
  "Team links & full schedules":"Enlaces del equipo y calendarios completos",
  "Full schedules, rosters and live updates at fremonthsathletics.org":"Calendarios completos, plantillas y novedades en fremonthsathletics.org",
  "Saved on this device. Live listings stay in the language they were entered.":"Se guarda en este dispositivo. Las listas en vivo se quedan en el idioma en que se ingresaron.",
  "Built by the ASB Tech Commission, ASB Leadership at Fremont High School, Sunnyvale (FUHSD). Spirit Wear submissions open only during spirit weeks. When they are open, they go only to ASB Spirit, Tech, and the advisor and are never shared publicly. Student IDs are used only to remove duplicate entries.":"Hecha por la Comisión de Tecnología de ASB, Liderazgo de ASB en Fremont High School, Sunnyvale (FUHSD). Los envíos de Spirit Wear se abren solo durante las semanas de espíritu. Cuando están abiertos, solo llegan a Espíritu, Tecnología y el asesor de ASB, y nunca se comparten públicamente. Los IDs de estudiante solo se usan para quitar entradas duplicadas.",
  "Ask Felipe answers simple questions from the app's data on your device. Other questions, your last few messages and, when you ask about your assignments, the matching Schoology items (title, due date and short description) are sent to Google's Gemini AI to write an answer. Answers to general questions, like when the fall play is, are kept for up to 6 hours so other students get them faster, without your messages or assignments. ASB doesn't save your questions, and no one at ASB reads them. Please don't share private information with Felipe.":"Pregúntale a Felipe responde las preguntas sencillas con los datos de la app en tu dispositivo. Las demás preguntas, tus últimos mensajes y, cuando preguntas por tus tareas, las tareas de Schoology que coinciden (título, fecha de entrega y descripción corta) se envían a Gemini, la IA de Google, para escribir la respuesta. Las respuestas a preguntas generales, como cuándo es la obra de otoño, se guardan hasta 6 horas para que otros estudiantes las reciban más rápido, sin tus mensajes ni tus tareas. ASB no guarda tus preguntas y nadie en ASB las lee. Por favor, no compartas información privada con Felipe.",
  "Spirit Wear submissions open during spirit weeks.":"Los envíos de Spirit Wear se abren durante las semanas de espíritu.",
  "When the next spirit week starts, its dress-up days will show here.":"Cuando empiece la próxima semana de espíritu, sus días temáticos aparecerán aquí.",
  "Dress up on a spirit day during a spirit week":"Vístete en un día de espíritu durante una semana de espíritu",
  "Show more events":"Ver más eventos","Show fewer events":"Ver menos eventos",
  "until class":"para la clase",
  // Sports view
  "★ Featured":"★ Destacados","★ Senior Night":"★ Noche de los seniors","Senior Night":"Noche de los seniors",
  "Teams in season":"Equipos en temporada","This week":"Esta semana","Coming up":"Próximamente","All upcoming":"Todos los próximos",
  "Recent results":"Resultados recientes","Upcoming games":"Próximos partidos","Upcoming meets":"Próximas competencias","Upcoming matches":"Próximos encuentros",
  "Away":"Visitante","League":"Liga","Scrimmage":"Amistoso","NEXT":"PRÓXIMO",
  "Score coming soon":"Marcador próximamente","Score not posted yet":"Marcador aún no publicado","Results on the team page":"Resultados en la página del equipo",
  "View games →":"Ver partidos →","View meets →":"Ver competencias →","View matches →":"Ver encuentros →",
  "Team page & roster →":"Página y plantilla del equipo →",
  "No upcoming games are listed right now.":"Por ahora no hay partidos próximos.",
  "No upcoming games are listed right now":"Por ahora no hay partidos próximos",
  "The schedule will show here in a moment. Every team's full schedule is also on":"El horario aparecerá aquí en un momento. El horario completo de cada equipo también está en",
  "Advisor:":"Asesor:",
  "Featured":"Destacado","View photos":"Ver fotos","Photos coming soon":"Fotos próximamente",
  "FTV morning announcements":"Anuncios matutinos de FTV","Past days":"Días anteriores",
  "Today’s FTV recap will show here once ASB posts it.":"El resumen de FTV de hoy aparecerá aquí cuando ASB lo publique.",
  "Full schedules, rosters & live updates at fremonthsathletics.org →":"Horarios completos, plantillas y novedades en fremonthsathletics.org →",
  "Pick a week…":"Elige una semana…",
  "Rally Week":"Semana de rally","Labor Day Week":"Semana del Día del Trabajo","Homecoming Week":"Semana de Homecoming",
  "Non-Duty Day Week":"Semana del día sin clases","Veterans Day Week":"Semana del Día de los Veteranos","Thanksgiving Week":"Semana de Acción de Gracias",
  "1st Semester Finals":"Finales del 1.er semestre","MLK Week":"Semana de MLK","Career Day Week":"Semana del Día de Carreras",
  "CAASPP Testing Week":"Semana de exámenes CAASPP","March Non-Duty Day Week":"Semana del día sin clases de marzo",
  "Senior Finals Week":"Semana de finales de seniors","2nd Semester Finals":"Finales del 2.º semestre",
  "Mon":"Lun","Tue":"Mar","Wed":"Mié","Thu":"Jue","Fri":"Vie",
  "B day + Rally":"Día B + Rally","B day + Homecoming Rally":"Día B + Rally de Homecoming","B day + Senior Goodbye Rally":"Día B + Rally de despedida de seniors",
  "Blocks 1–7":"Bloques 1–7","Career Day":"Día de Carreras",
  "Finals: 4th & 7th":"Finales: 4.º y 7.º","Finals: 5th & 6th":"Finales: 5.º y 6.º","Finals: 1st & 3rd":"Finales: 1.º y 3.º","Finals: 1st & 2nd":"Finales: 1.º y 2.º",
  "Finals: 2nd (min day)":"Finales: 2.º (día corto)","Finals: 3rd (last day)":"Finales: 3.º (último día)",
  "Labor Day":"Día del Trabajo","Teacher Non-Duty Day":"Día sin clases","Veterans Day":"Día de los Veteranos",
  "Thanksgiving Break":"Vacaciones de Acción de Gracias","Thanksgiving":"Acción de Gracias","MLK Jr. Day":"Día de MLK Jr.",
  "Non-Duty Day":"Día sin clases","Memorial Day":"Día de los Caídos","Teacher Work Day":"Día de trabajo para maestros",
  "Rally week template":"Plantilla de semana de rally","early September":"principios de septiembre","Oct 5–9, 2026":"5–9 de oct. de 2026",
  "Oct 12–16, 2026":"12–16 de oct. de 2026","Nov 9–13, 2026":"9–13 de nov. de 2026","Nov 23–27, 2026":"23–27 de nov. de 2026",
  "Dec 14–18, 2026":"14–18 de dic. de 2026","mid-January":"mediados de enero","early February":"principios de febrero",
  "early March · 11th graders test":"principios de marzo · examen de 11.º grado","Mar 15–19, 2027":"15–19 de mar. de 2027",
  "late May":"finales de mayo","early June · 9th–11th":"principios de junio · 9.º a 11.º",
  "A regular week, but Friday's Tutorial becomes the Rally (10:10–10:50).":"Una semana normal, pero la Tutoría del viernes se convierte en el Rally (10:10–10:50).",
  "Friday runs a B day with the Homecoming Rally replacing Tutorial.":"El viernes es Día B y el Rally de Homecoming reemplaza la Tutoría.",
  "Veterans Day is on Wednesday this year, so Monday is an A day and Tuesday is a B day.":"Este año el Día de los Veteranos es el miércoles, así que el lunes es Día A y el martes es Día B.",
  "Monday is an A day and Tuesday is a B day. There is no school Wednesday through Friday for Thanksgiving Break.":"El lunes es Día A y el martes es Día B. No hay clases de miércoles a viernes por las vacaciones de Acción de Gracias.",
  "Monday is a custom all-blocks Career Day; Tue–Fri are normal A/B.":"El lunes es el Día de Carreras con todos los bloques; de martes a viernes son días A y B normales.",
  "11th graders test Tue–Thu; other grades have a delayed start, so check announcements.":"Los de 11.º grado tienen examen de martes a jueves; los demás grados empiezan más tarde, así que revisa los anuncios.",
  "Senior finals happen in class. Friday closes with the Senior Goodbye Rally.":"Los finales de seniors son en clase. El viernes cierra con el Rally de despedida de seniors.",
  "Led by:":"Liderado por:",
  "Home":"Inicio","Schedule":"Horario","Spirit":"Espíritu","Clubs":"Clubes","Sports":"Deportes","More":"Más",
  "Sign in":"Iniciar sesión","Skip to main content":"Saltar al contenido principal",
  "The One Nest for":"El nido central para","Everything FHS":"Todo lo de FHS",
  "Every event, every bell, every club, in one place, for every Firebird. No app to download, and no login needed to look around.":"Cada evento, cada campana, cada club, en un solo lugar, para cada Firebird. No hay que descargar ninguna app ni iniciar sesión para explorar.",
  "Bell schedule":"Horario de campanas","Browse clubs":"Explorar clubes","Next up":"Próximo","Upcoming events":"Próximos eventos",
  "left":"restante","Loading…":"Cargando…","Normal week":"Semana normal","Special weeks":"Semanas especiales",
  "Today":"Hoy","Monday":"Lunes","Tuesday":"Martes","Wednesday":"Miércoles","Thursday":"Jueves","Friday":"Viernes",
  "A day":"Día A","B day":"Día B","Period":"Periodo","Starts":"Empieza","Ends":"Termina",
  "Choose a special week":"Elige una semana especial","Bell schedule for the selected day":"Horario de campanas para el día seleccionado",
  "Official 2026–27 FHS bell schedule. The special weeks (rallies, finals, CAASPP, holidays) are built right in. Dates shift a little year to year, so for the exact week trust the announcements. Go Firebirds!":"Horario oficial de campanas de FHS 2026–27. Las semanas especiales (rallies, finales, CAASPP, días feriados) ya están incluidas. Las fechas cambian un poco cada año, así que para la semana exacta confía en los anuncios. ¡Vamos Firebirds!",
  "Spirit points":"Puntos de espíritu","How points work":"Cómo funcionan los puntos",
  "Dress up on a spirit day (submit a photo below)":"Vístete en un día de espíritu (envía una foto abajo)",
  "Your grade wins the rally":"Tu grado gana el rally","Your grade takes second at the rally":"Tu grado queda en segundo lugar en el rally",
  "Your grade wins an Olympia (3v3 hoops, soccer, chess…)":"Tu grado gana una Olympia (básquetbol 3v3, fútbol, ajedrez…)",
  "One dress-up submission per student per day, and duplicates are removed before points post. Photos are only seen by ASB Spirit & Tech and your advisor.":"Un envío de atuendo por estudiante por día, y los duplicados se eliminan antes de sumar puntos. Las fotos solo las ven ASB Espíritu y Tecnología y tu consejero.",
  "Submit your Spirit Wear!":"¡Envía tu Spirit Wear!","Full name":"Nombre completo","Enter your first and last name.":"Escribe tu nombre y apellido.",
  "Grade":"Grado","Choose your grade…":"Elige tu grado…","9 · Freshman":"9 · Primer año","10 · Sophomore":"10 · Segundo año","11 · Junior":"11 · Tercer año","12 · Senior":"12 · Cuarto año",
  "Pick your grade so points go to the right class.":"Elige tu grado para que los puntos vayan a la clase correcta.",
  "Student ID":"ID estudiantil","Used only to prevent duplicate submissions.":"Se usa solo para evitar envíos duplicados.",
  "Enter your student ID (numbers only, 5–7 digits).":"Escribe tu ID estudiantil (solo números, 5–7 dígitos).",
  "Spirit day":"Día de espíritu","Which day is this for?":"¿Para qué día es esto?",
  "Mon · Island (beach)":"Lun · Isla (playa)","Tue · Outwit (nerd)":"Mar · Outwit (nerd)","Wed · Outlast (camo)":"Mié · Outlast (camuflaje)","Thu · Outplay (jersey)":"Jue · Outplay (jersey)","Fri · Tribe (class colors)":"Vie · Tribu (colores de clase)",
  "Choose the spirit day you dressed up for.":"Elige el día de espíritu para el que te vestiste.",
  "Photo of your fit":"Foto de tu atuendo","Attach a photo, since that’s how Spirit verifies the point.":"Adjunta una foto, ya que así es como Espíritu verifica el punto.",
  "Check my fit":"Revisa mi atuendo",
  "On-device check that reads your photo and tells you if the outfit matches the spirit day. Nothing leaves your phone, and Spirit still confirms every point.":"Revisión en tu dispositivo que lee tu foto y te dice si el atuendo coincide con el día de espíritu. Nada sale de tu teléfono, y Espíritu confirma cada punto.",
  "Send it in · +1 pt":"Envíalo · +1 pt","Add your photo and day, then tap":"Agrega tu foto y el día, luego toca","to unlock this.":"para desbloquear esto.",
  "All":"Todos","Arts":"Artes","Service":"Servicio","Athletics":"Atletismo","Culture":"Cultura",
  "Find your club":"Encuentra tu club","Search clubs":"Buscar clubes",
  "No clubs match that search. Try a different name or clear the search.":"Ningún club coincide con esa búsqueda. Prueba otro nombre o borra la búsqueda.",
  "Club events this year":"Eventos de clubes este año","Clubs Day":"Día de Clubes","Multicultural Fair":"Feria Multicultural","Multicultural Fair sign-ups close, 11:59 PM":"Cierran las inscripciones para la Feria Multicultural, 11:59 PM","Sign up to represent your culture":"Inscríbete para representar tu cultura","Club Trivia Night":"Noche de Trivia de Clubes","Club Grub Day":"Día de Comida de Clubes","Clubs":"Clubes",
  "The fall club fair. Walk the quad, meet the clubs, and sign up in person.":"La feria de clubes de otoño. Recorre el quad, conoce los clubes e inscríbete en persona.",
  "Wed Sep 16 · the quad · lunch":"Mié 16 de sep. · el quad · almuerzo","Wed Oct 28 · lunch":"Mié 28 de oct. · almuerzo",
  "Wed Jan 27 · evening":"Mié 27 de ene. · noche","Wed Apr 21 · the quad · lunch":"Mié 21 de abr. · el quad · almuerzo",
  "Follow":"Sigue a","on Instagram for the latest club info.":"en Instagram para lo último de los clubes.",
  "View the full official clubs list ↗":"Ver la lista oficial completa de clubes ↗",
  "New club interviews":"Entrevistas para clubes nuevos","Clubs list finalized":"Lista de clubes finalizada",
  "Clubs Day sign-ups (for clubs)":"Inscripciones para el Día de Clubes (para clubes)","First monthly check-in due, 11:59 PM":"Vence la primera revisión mensual, 11:59 PM",
  "Second-round new club applications open":"Abre la segunda ronda de solicitudes para clubes nuevos","Club renewals":"Renovación de clubes",
  "Sep 2–9":"2–9 de sep.","Sep 9–10":"9–10 de sep.","Sep 9–13":"9–13 de sep.","Sep 16":"16 de sep.","Sep 30":"30 de sep.","Oct 28":"28 de oct.",
  "January":"Enero","Jan 27":"27 de ene.","Apr 21":"21 de abr.","May":"Mayo","Jan":"Ene","Apr":"Abr","Aug":"Ago","Dec":"Dic",
  "Performances and food celebrating Fremont’s cultures during lunch, hosted by our culture and identity clubs.":"Presentaciones y comida que celebran las culturas de Fremont durante el almuerzo, organizadas por nuestros clubes de cultura e identidad.",
  "Team trivia hosted by the Clubs Commission. Bring your club and test what you know.":"Trivia por equipos organizada por la Comisión de Clubes. Trae tu club y pon a prueba lo que sabes.",
  "Clubs sell food on campus. Come hungry and support your favorite clubs.":"Los clubes venden comida en el campus. Ven con hambre y apoya a tus clubes favoritos.",
  "Key dates & deadlines":"Fechas y plazos clave","Fall semester":"Semestre de otoño","Spring semester":"Semestre de primavera",
  "A monthly check-in form goes out on the 1st of every month and is due at the end of that month.":"Un formulario de revisión mensual se envía el día 1 de cada mes y vence al final de ese mes.",
  "Club info meeting slides":"Diapositivas de la reunión informativa de clubes",
  "The full Clubs Commission info deck, with everything above in more detail.":"La presentación completa de la Comisión de Clubes, con todo lo anterior en más detalle.",
  "Open the slides in a new tab":"Abrir las diapositivas en una pestaña nueva",
  "How clubs work":"Cómo funcionan los clubes","Starting a new club":"Iniciar un club nuevo","Staying official":"Mantenerse oficial","Strikes":"Faltas",
  "Find a teacher advisor who can be at every meeting.":"Encuentra a un maestro consejero que pueda asistir a cada reunión.",
  "Get 10+ interested students. All 10 type their own names from their own accounts so signatures can be verified.":"Reúne a 10 o más estudiantes interesados. Los 10 escriben su propio nombre desde su propia cuenta para poder verificar las firmas.",
  "Write a club constitution in a Google Doc (purpose, membership requirements and obligations, officer roles) and share it with the clubs account.":"Escribe la constitución del club en un Google Doc (propósito, requisitos y obligaciones de los miembros, cargos de la directiva) y compártela con la cuenta de clubes.",
  "Submit the new-club application form, then complete your club interview.":"Envía el formulario de solicitud para club nuevo y luego completa la entrevista de tu club.",
  "If you pass, you get a confirmation email from fremontclubs@gmail.com.":"Si te aprueban, recibirás un correo de confirmación de fremontclubs@gmail.com.",
  "Missed this round? A second application round opens in January.":"¿Te perdiste esta ronda? Una segunda ronda de solicitudes abre en enero.",
  "Complete the monthly check-in: a photo of your meeting with 10 members and your advisor.":"Completa la revisión mensual: una foto de tu reunión con 10 miembros y tu consejero.",
  "Keep your club’s Google Drive folder updated.":"Mantén al día la carpeta de Google Drive de tu club.",
  "Strike 1 is a warning, strike 2 is a meeting with you and your advisor, and strike 3 means the club is disbanded. You can appeal a strike within the same school year.":"La falta 1 es una advertencia, la falta 2 es una reunión contigo y tu consejero, y la falta 3 significa que el club se disuelve. Puedes apelar una falta dentro del mismo año escolar.",
  "No School":"Sin clases",
  "Hold at least one meeting a month.":"Realiza al menos una reunión al mes.",
  "Take part in at least 2 club events a year.":"Participa en al menos 2 eventos de clubes al año.",
  "Questions & links":"Preguntas y enlaces","Get in touch":"Ponte en contacto","on Instagram":"en Instagram",
  "Handbook, tracker & clubs list":"Manual, registro y lista de clubes",
  "The club handbook, accountability tracker, and the full clubs list live on the ASB site.":"El manual de clubes, el registro de responsabilidad y la lista completa de clubes están en el sitio de ASB.",
  "Open the clubs page":"Abrir la página de clubes",
  "Register":"Registro","Team shop":"Tienda del equipo","Donate":"Donar","News":"Noticias","Calendar":"Calendario","Contact":"Contacto",
  "Sport":"Deporte","Level":"Nivel","All sports":"Todos los deportes","All levels":"Todos los niveles","Loading Fremont Athletics…":"Cargando Fremont Athletics…",
  "Settings":"Ajustes","Language":"Idioma","Text size":"Tamaño de texto","Normal":"Normal","Large":"Grande","Motion mode":"Modo movimiento","Off":"Apagado","On":"Encendido",
  "Your choices are saved on this device. Menus and buttons switch to Spanish; live listings stay in the language they were entered.":"Tus preferencias se guardan en este dispositivo. Los menús y botones cambian a español; las listas en vivo permanecen en el idioma en que se ingresaron.",
  "Feedback & more":"Comentarios y más","Tell ASB anything":"Dile lo que sea a ASB",
  "Event ideas, questions, or shout-outs. Add your name and school email so ASB can follow up. It comes straight to us, with no extra steps.":"Ideas de eventos, preguntas o saludos. Agrega tu nombre y tu correo escolar para que ASB pueda responderte. Nos llega directamente, sin pasos extra.",
  "Your name":"Tu nombre","Add your first and last name.":"Agrega tu nombre y apellido.","School email":"Correo escolar",
  "Add a valid email so ASB can reply.":"Agrega un correo válido para que ASB pueda responder.","Message":"Mensaje",
  "Write a message first. Even one sentence helps.":"Escribe un mensaje primero. Incluso una oración ayuda.","Send to ASB":"Enviar a ASB","Sending…":"Enviando…",
  "Find ASB":"Encuentra a ASB","for photos, FTV, resources, and store links":"para fotos, FTV, recursos y enlaces de la tienda",
  "ASB Leadership · Fremont High School, Sunnyvale (FUHSD)":"Liderazgo de ASB · Fremont High School, Sunnyvale (FUHSD)",
  "About this app":"Acerca de esta app",
  "Privacy policy":"Política de privacidad",
  "Contact ASB":"Contactar a ASB",
  "Weather data by":"Datos del clima de",
  "In this app, Ask Felipe answers only from the school's own information: the bell schedule, school days, events, games, clubs, spirit points and announcements. It doesn't use AI. Questions it can't answer on your phone go to the ASB server, which reads the same school information and doesn't keep your messages. Please don't share private information with Felipe.":"En esta app, Pregúntale a Felipe responde solo con la información de la escuela: el horario de timbres, los días de clase, los eventos, los partidos, los clubes, los puntos de espíritu y los anuncios. No usa IA. Las preguntas que no puede responder en tu teléfono van al servidor de ASB, que lee la misma información de la escuela y no guarda tus mensajes. Por favor, no compartas información privada con Felipe.",
  "Motion mode: Off":"Modo movimiento: Apagado","Motion mode: On":"Modo movimiento: Encendido",
  "Motion mode swaps the card layout for scroll animations and a swipeable events row. Off keeps the classic look.":"El modo movimiento cambia el diseño de tarjetas por animaciones de desplazamiento y una fila de eventos deslizable. Apagado mantiene el estilo clásico.",
  "Ask Felipe":"Pregúntale a Felipe","Hi! Ask me about your schedule, events, clubs, sports, or your classes and assignments.":"¡Hola! Pregúntame sobre tu horario, eventos, clubes, deportes, o tus clases y tareas.",
  // Fixed replies from /api/ask (api/ask.js MSG)
  "Ask Felipe isn't set up yet. For now, please check the Schedule, Clubs, Sports and More tabs.":"Pregúntale a Felipe todavía no está listo. Por ahora, revisa las pestañas Horario, Clubes, Deportes y Más.",
  "Felipe needs a short break. Please wait a minute and ask again, or check the Schedule, Clubs and Sports tabs in the meantime.":"Felipe necesita un breve descanso. Espera un minuto y vuelve a preguntar, o mientras tanto revisa las pestañas Horario, Clubes y Deportes.",
  "I couldn't answer that one. Try asking about the bell schedule, clubs, events or sports.":"No pude responder esa pregunta. Intenta preguntar sobre el horario de campanas, los clubes, los eventos o los deportes.",
  "Felipe is having a moment. Please try again in a bit, or check the Schedule, Clubs and Sports tabs.":"Felipe tiene un pequeño problema en este momento. Inténtalo de nuevo en un rato, o revisa las pestañas Horario, Clubes y Deportes.",
  "Send":"Enviar","Felipe is an AI and can make mistakes. Answers aren't monitored live.":"Felipe es una IA y puede equivocarse. Las respuestas no se supervisan en vivo.","Felipe answers from the school's own information and can be out of date. Answers aren't monitored live.":"Felipe responde con la información de la escuela y puede estar desactualizado. Las respuestas no se supervisan en vivo.","Close":"Cerrar",
  "Google sign-in":"Iniciar sesión con Google",
  "Sign in with your school Google account to see your name on the app. Photos and points still only go where you send them.":"Inicia sesión con tu cuenta escolar de Google para ver tu nombre en la app. Las fotos y los puntos solo van a donde tú los envías.",
  "Google sign-in isn't reachable on this network right now. Everything else in the app still works.":"El inicio de sesión con Google no está disponible en esta red por ahora. Todo lo demás en la app sigue funcionando.",
  "Sign out":"Cerrar sesión",
  "Go Firebirds. Built with care by the Tech Commission at Fremont High School, FUHSD.":"¡Vamos Firebirds! Hecho con dedicación por la Comisión de Tecnología de Fremont High School, FUHSD.",
  "Accessibility issues? Tell us in the feedback box. We fix those first.":"¿Problemas de accesibilidad? Dinos en la caja de comentarios. Esos los arreglamos primero."
};
var I18N_ATTR = {
  "Search clubs…":"Busca clubes…",
  "Schedule view":"Vista del horario","Class spirit standings":"Clasificación de espíritu por clase","Class spirit standings chart":"Gráfica de la clasificación de espíritu",
  "Filter clubs by category":"Filtrar clubes por categoría","Choose a day":"Elige un día","Team resources":"Recursos del equipo",
  "Search clubs by name…":"Busca clubes por nombre…",
  "Ask about school, clubs, homework…":"Pregunta sobre la escuela, clubes, tareas…","Ask about bells, events, games, clubs…":"Pregunta sobre horarios, eventos, partidos, clubes…",
  "Your name":"Tu nombre","Student ID":"ID estudiantil",
  "Close":"Cerrar","Your question":"Tu pregunta",
  "Primary":"Principal","Home":"Inicio","Bell schedule":"Horario de campanas","Spirit points":"Puntos de espíritu","Clubs":"Clubes","Sports":"Deportes","More":"Más",
  "Clear search":"Borrar búsqueda","Announcement":"Anuncio","Dismiss announcement":"Cerrar el anuncio","Club categories":"Categorías de clubes"
};
var fhLang = "en", fhTextSize = "normal";
try{ fhLang = localStorage.getItem("fhLang")==="es" ? "es" : "en"; }catch(e){}
try{ fhTextSize = localStorage.getItem("fhTextSize") || "normal"; }catch(e){}
function fhT(key, fallback){ return fallback; }
// Names and what people type or Felipe answers are never translated ("Felipe", "Back").
var I18N_SKIP = "[data-noi18n], .askmsg:not([data-i18n-ok])";
var _i18nOrig = (typeof WeakMap!=="undefined") ? new WeakMap() : null;
function walkI18n(root, es){
  if(!root || !_i18nOrig || !document.createTreeWalker) return;
  var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  var n;
  while(n = w.nextNode()){
    var p = n.parentNode; if(!p) continue;
    var tag = p.nodeName;
    if(tag==="SCRIPT"||tag==="STYLE"||tag==="TEXTAREA") continue;
    if(p.closest && p.closest(I18N_SKIP)) continue;
    if(!_i18nOrig.has(n)) _i18nOrig.set(n, n.nodeValue);
    var orig = _i18nOrig.get(n);
    var key = orig.trim();
    if(!key){ continue; }
    if(es && I18N_EN_ES[key]!==undefined){ n.nodeValue = orig.replace(key, I18N_EN_ES[key]); }
    else { n.nodeValue = orig; }
  }
}
function applyAttrI18n(es){
  document.querySelectorAll("[placeholder]").forEach(function(el){
    if(!el.hasAttribute("data-ph-en")) el.setAttribute("data-ph-en", el.getAttribute("placeholder")||"");
    var en = el.getAttribute("data-ph-en");
    el.setAttribute("placeholder", (es && I18N_ATTR[en]) || en);
  });
  document.querySelectorAll("[aria-label]").forEach(function(el){
    var cur = el.getAttribute("aria-label")||"";
    if(!el.hasAttribute("data-al-en")){ if(!I18N_ATTR[cur]) return; el.setAttribute("data-al-en", cur); }
    var en = el.getAttribute("data-al-en");
    el.setAttribute("aria-label", (es && I18N_ATTR[en]) || en);
  });
}
var _i18nObserver = null;
function startI18nObserver(){
  if(_i18nObserver || typeof MutationObserver==="undefined") return;
  _i18nObserver = new MutationObserver(function(muts){
    if(fhLang!=="es") return;
    for(var i=0;i<muts.length;i++){
      var added = muts[i].addedNodes;
      for(var j=0;j<added.length;j++){
        var node = added[j];
        if(node.nodeType===1) walkI18n(node, true);
        else if(node.nodeType===3){
          if(node.parentElement && node.parentElement.closest(I18N_SKIP)) continue;
          if(!_i18nOrig.has(node)) _i18nOrig.set(node, node.nodeValue);
          var key=node.nodeValue.trim();
          if(key && I18N_EN_ES[key]!==undefined) node.nodeValue = node.nodeValue.replace(key, I18N_EN_ES[key]);
        }
      }
    }
  });
  try{ _i18nObserver.observe(document.body, {childList:true, subtree:true}); }catch(e){}
}
function applyLang(){
  var es = (fhLang==="es");
  walkI18n(document.body, es);
  applyAttrI18n(es);
  document.documentElement.setAttribute("lang", fhLang);
  document.querySelectorAll("[data-lang]").forEach(function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-lang")===fhLang)); });
  startI18nObserver();
  var fabName = document.querySelector("#askFab span + span"); if(fabName) setText(fabName, es ? "a Felipe" : "Felipe");
  var fbOk = document.getElementById("fbOk"); if(fbOk) fbOk.classList.remove("show","retry"); // an old message would stay in the old language
  if(typeof renderSports==="function" && document.getElementById("sportsBody")) { try{ renderSports(); }catch(e){} }
  if(typeof renderClubs==="function" && document.getElementById("clubGrid")) { try{ renderClubs(); }catch(e){} }
  // Text the app builds itself (tr) is redrawn in the new language.
  try{
    renderBarRace(); tickClock(); tickNowChip(); lastEventsHtml = ""; renderEvents(); tickCountdown(); renderFTV(); updateSportsStamp(); renderClubDates();
    if(pickedDay==="auto") renderToday(); else if(SCHEDULES[pickedDay]) renderDay({rows:SCHEDULES[pickedDay].rows}); else if(pickedWeek>=0) renderWeek(SPECIAL_WEEKS[pickedWeek]);
    if(pickedWeek>=0) renderWeek(SPECIAL_WEEKS[pickedWeek]);
    applySignedInUI(); refreshSigninDialog(); renderSchoology(); renderSpiritWear();
  }catch(e){}
}
function setLang(l){ fhLang = (l==="es"?"es":"en"); try{ localStorage.setItem("fhLang", fhLang); }catch(e){} applyLang(); }
function applyTextSize(){
  document.documentElement.classList.toggle("bigtext", fhTextSize==="large");
  document.querySelectorAll("[data-textsize]").forEach(function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-textsize")===fhTextSize)); });
}
function setTextSize(v){ fhTextSize = (v==="large"?"large":"normal"); try{ localStorage.setItem("fhTextSize", fhTextSize); }catch(e){} applyTextSize(); }
(function initSettings(){
  document.addEventListener("click", function(e){
    var l = e.target.closest && e.target.closest("[data-lang]");
    if(l){ setLang(l.getAttribute("data-lang")); return; }
    var t = e.target.closest && e.target.closest("[data-textsize]");
    if(t){ setTextSize(t.getAttribute("data-textsize")); return; }
    if(e.target.closest && e.target.closest("#motionToggle2") && typeof setMotion==="function"){ setMotion(!(typeof motionOn!=="undefined"&&motionOn)); }
  });
  applyLang(); applyTextSize();
})();

/* =====================================================
   Ask Felipe: the school-life assistant (felipe-core.js + /api/ask)
   Every question runs FelipeCore.classify first, in about 0.02 ms and with no network:
   - "local": answered from data the app already holds (bells, events, games, spirit,
     announcements), with a gold edge. If the app isn't sure, the question goes to the server.
   - "cannot": a short canned reply. "crisis": shown at once, with call/text buttons.
   - "llm": POST /api/ask with stream:true; the answer is drawn word by word as it arrives.
   Every reply but crisis gets the same short "thinking" pause and quick reveal (see pacing
   below), so cached and on-phone answers don't look instant.
     If streaming fails before any text, it asks again with stream:false (plain JSON).
   The last 6 turns go along as history. For assignment questions, the matching items from
   the student's own Schoology list (fh_schoology_v1) go along as context.assignments;
   they stay in this browser otherwise and the server never stores them.
   A modal dialog: focus moves into it, Tab stays inside, Escape or Close returns focus to
   the button. Replies land in a role=log; #askSay announces "thinking" and then each
   finished answer once.
===================================================== */
(function(){
  var fab=document.getElementById("askFab"), panel=document.getElementById("askPanel");
  if(!fab||!panel) return;
  var log=document.getElementById("askLog"), form=document.getElementById("askForm"), input=document.getElementById("askInput");
  var close=document.getElementById("askClose"), back=document.getElementById("askBack"), chips=document.getElementById("askChips");
  var Core = (typeof window!=="undefined" && window.FelipeCore) || null;
  // Time that only moves forward, so a phone that corrects its clock mid-answer can't stall Felipe.
  function clock(){ return (window.performance && performance.now) ? performance.now() : new Date().getTime(); }
  var lastSend=-1e9, busy=false, queue=[], gen=0;
  var hist=[]; // [{ role:"user"|"model", text }], newest last; only real answers are kept
  var HIST_TURNS=6, HIST_CHARS=500, ASK_TIMEOUT_MS=30000, LLM_GAP_MS=1500;
  var lastAssign=null; // the Schoology items sent with the last assignment question, for "the first one" follow-ups
  // A random id for this browser, so the server's rate limit counts this student and not the
  // whole school network. It identifies nothing and is never stored on the server.
  var cid = (function(){
    try{
      var v = localStorage.getItem("fh_felipe_cid");
      if(v && /^[A-Za-z0-9_-]{12,64}$/.test(v)) return v;
      var a = new Uint8Array(16); (window.crypto||window.msCrypto).getRandomValues(a);
      v = Array.prototype.map.call(a, function(b){ return ("0"+b.toString(16)).slice(-2); }).join("");
      localStorage.setItem("fh_felipe_cid", v); return v;
    }catch(e){ return ""; }
  })();

  function isOpen(){ return !panel.hidden; }
  function open(){
    panel.hidden=false; if(back) back.hidden=false;
    fab.setAttribute("aria-expanded","true");
    renderChips();
    // Touch screens: no automatic keyboard, which would cover the suggestions and push the page up.
    setTimeout(function(){ if(input && !(window.matchMedia && matchMedia("(pointer: coarse)").matches)) input.focus(); },50);
  }
  function hide(returnFocus){
    if(!isOpen()) return;
    panel.hidden=true; if(back) back.hidden=true;
    fab.setAttribute("aria-expanded","false");
    if(returnFocus) fab.focus();
  }
  window.resetFelipe = function(){
    gen++; queue=[]; busy=false; hist=[]; lastAssign=null; answered=0; passed={}; shownChips=[]; lastAsk=null;
    log.removeAttribute("aria-busy"); input.value="";
    [].slice.call(log.children).forEach(function(x, i){ if(i) x.remove(); });
    if(sayEl) sayEl.textContent="";
    chips.innerHTML=""; chips.hidden=true; if(isOpen()) renderChips();
  };
  window.closeFelipe = function(){ if(!isOpen()) return false; hide(true); return true; };
  fab.addEventListener("click", function(){ isOpen() ? hide(true) : open(); });
  if(close) close.addEventListener("click", function(){ hide(true); });
  if(back) back.addEventListener("click", function(){ hide(false); });
  // A click anywhere outside the panel and the button closes it (focus stays where clicked).
  document.addEventListener("click", function(e){
    if(!isOpen() || !e.target.closest) return;
    // The path is fixed when the click starts, so a button that removes itself (Try again) still counts as inside.
    var path = e.composedPath ? e.composedPath() : [];
    if(path.indexOf(panel)>=0 || path.indexOf(fab)>=0 || e.target.closest("#askPanel") || e.target.closest("#askFab")) return;
    hide(false);
  });
  // Escape closes and returns focus to the button; Tab and Shift+Tab stay inside the panel.
  document.addEventListener("keydown", function(e){
    if(!isOpen()) return;
    if(e.key==="Escape"){ e.preventDefault(); hide(true); return; }
    if(e.key!=="Tab") return;
    var f=[].slice.call(panel.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])'))
      .filter(function(el){ return !el.disabled && el.offsetParent!==null; });
    if(!f.length) return;
    var first=f[0], last=f[f.length-1], a=document.activeElement;
    if(!panel.contains(a)){ e.preventDefault(); (e.shiftKey?last:first).focus(); }
    else if(e.shiftKey && a===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && a===last){ e.preventDefault(); first.focus(); }
  });

  /* ---------- starter questions (shown until the first question) ---------- */
  function sgyOn(){ return typeof sgyConnected==="function" && sgyConnected() && sgy && Array.isArray(sgy.items) && sgy.items.length>0; }
  function renderChips(){
    if(!chips) return;
    if(hist.length || log.querySelector(".askmsg.me")){ // past the first question: follow-ups own the row
      if(lastAsk && lastAsk.lang!==fhLang && !busy) followUps(lastAsk.c, lastAsk.q); // in the language used now
      return;
    }
    var list=[ tr("What period is it?","¿Qué periodo es ahora?"), tr("When is the next home game?","¿Cuándo es el próximo partido en casa?") ];
    list.push(sgyOn() ? tr("What's due this week?","¿Qué tengo pendiente esta semana?") : NATIVE ? tr("What's happening this week?","¿Qué hay esta semana?") : tr("Help me plan my week","Ayúdame a planear mi semana"));
    showChips(list);
  }

  /* ---------- the log ---------- */
  function nearBottom(){ return log.scrollHeight - log.scrollTop - log.clientHeight < 60; }
  function toBottom(){ log.scrollTop=log.scrollHeight; }
  function add(text, who){ var d=document.createElement("div"); d.className="askmsg "+who; d.textContent=text; log.appendChild(d); toBottom(); return d; }
  function crisisActions(d, lang, reason){
    var es = lang==="es";
    var row=document.createElement("div"); row.className="askact";
    var list = [["tel:988", es ? "Llamar al 988" : "Call 988"],
      es ? ["sms:988?&body=AYUDA", "Enviar AYUDA al 988"] : ["sms:988", "Text 988"],
      ["sms:741741?&body=HOME", es ? "Enviar HOME al 741741" : "Text HOME to 741741"]];
    if(reason==="abuse") list.unshift(["tel:18004224453", es ? "Llamar a Childhelp" : "Call Childhelp"]);
    list.forEach(function(x){ var a=document.createElement("a"); a.href=x[0]; a.className="btn gold"; a.textContent=x[1]; row.appendChild(a); });
    d.appendChild(row);
  }
  // own: the turn is about signed-in Schoology data (see sgyNoAI), so it is never sent to an AI.
  function remember(role, text, own){
    hist.push({ role:role, text:String(text||"").slice(0,HIST_CHARS), sgy:!!own });
    if(hist.length>HIST_TURNS) hist=hist.slice(-HIST_TURNS);
  }
  // Gemini is asked for plain text with "- " bullets; tidy the odd bit of markdown anyway.
  // Keeps **bold** and "- " bullets (rich() draws them); drops headers and other markup.
  function plain(s){
    return String(s||"").replace(/__([^_\n]+)__/g,"**$1**")
      .replace(/^[ \t]*[*•][ \t]+/gm,"- ").replace(/^#{1,6}[ \t]+/gm,"").replace(/\s*\u2014\s*/g,", ");
  }
  var unbold = function(s){ return String(s||"").replace(/\*\*/g,""); };
  // The finished answer as DOM (never innerHTML): "- " lines become a list, **x** becomes bold.
  function rich(s){
    var frag=document.createDocumentFragment(), ul=null, para=null;
    function inline(el, t){
      String(t).split(/(\*\*[^*\n]+\*\*)/).forEach(function(part){
        if(!part) return;
        if(/^\*\*[^*\n]+\*\*$/.test(part)){ var b=document.createElement("strong"); b.textContent=part.slice(2,-2); el.appendChild(b); }
        else el.appendChild(document.createTextNode(part.replace(/\*\*/g,"")));
      });
    }
    String(s||"").replace(/\n{3,}/g,"\n\n").split("\n").forEach(function(line){
      var m=/^[ \t]*(?:-|\d+[.)])[ \t]+(.*)$/.exec(line);
      if(m){
        if(!ul){ ul=document.createElement(/^[ \t]*\d/.test(line) ? "ol" : "ul"); ul.className="askli"; frag.appendChild(ul); }
        var li=document.createElement("li"); inline(li, m[1]); ul.appendChild(li); para=null; return;
      }
      ul=null;
      if(!line.trim()){ para=null; return; }
      if(para) para.appendChild(document.createTextNode("\n")); else { para=document.createElement("p"); para.className="askp"; frag.appendChild(para); }
      inline(para, line);
    });
    return frag;
  }

  /* ---------- the app's own data, for instant answers ---------- */
  // Only live data (or the last good copy of it): until the Events tab has loaded once on this
  // phone, EVENTS is the built-in starter list, which can be out of date, so event questions go
  // to the server, which reads the sheet.
  function appData(){
    return { now: nowPST(), schedules: SCHEDULES, specialDays: SPECIAL_DAYS, noClasses: NO_CLASSES, schoolYear: SCHOOL_YEAR,
      events: eventsCurated ? EVENTS : [], games: sportsGames || [], spirit: spiritStandings || [], announcements: annAll || FTV_FEED, clubs: CLUBS };
  }

  /* ---------- the server: streamed, with a plain JSON fallback ---------- */
  function post(body, signal){
    return fetch(API_BASE + "/api/ask",{ method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(body), signal:signal });
  }
  function withTimeout(ms){
    var c = typeof AbortController!=="undefined" ? new AbortController() : null;
    var t = c ? setTimeout(function(){ c.abort(); }, ms) : null;
    return { signal: c ? c.signal : undefined, done: function(){ if(t) clearTimeout(t); } };
  }
  var TRY_AGAIN = function(){ return tr("Hmm, try asking that a different way.","Mmm, intenta preguntarlo de otra forma."); };
  var BUSY = function(){ return tr("Felipe is answering a lot of questions right now. Please try again in a minute.","Felipe está respondiendo muchas preguntas ahora mismo. Inténtalo de nuevo en un minuto."); };
  function busyText(text, wait){
    var w = Math.max(0, Math.round(+wait||0));
    if(!w) return text;
    return text+" "+(w<=90 ? tr("You can ask again in about "+w+" seconds.","Puedes volver a preguntar en unos "+w+" segundos.")
      : tr("You can ask again in about "+Math.ceil(w/60)+" minutes.","Puedes volver a preguntar en unos "+Math.ceil(w/60)+" minutos."));
  }
  // Resolves { text, fallback?, partial? }. onText(textSoFar) runs as words arrive.
  // Rejects with e.noServer=true only when the request never got a streamed reply (network
  // failure or an old server answering JSON without text), so only then is plain JSON tried.
  // A stream that arrived but carried no text never triggers a second Gemini call.
  async function askStream(body, onText){
    var to = withTimeout(ASK_TIMEOUT_MS), text = "", res;
    try{
      try{ res = await post(Object.assign({}, body, { stream:true }), to.signal); }
      catch(e){ var ne = new Error("fetch failed"); ne.noServer = !(to.signal && to.signal.aborted); throw ne; }
      var ct = (res.headers.get("content-type")||"").toLowerCase();
      if(ct.indexOf("text/event-stream")<0 || !res.body || !res.body.getReader || typeof TextDecoder==="undefined"){
        var d = null; try{ d = await res.json(); }catch(e){}
        if(d && typeof d.answer==="string" && d.answer.trim()) return { text: d.retryAfter ? busyText(d.answer, d.retryAfter) : d.answer, fallback:!!d.fallback, source:d.source||"", note:typeof d.note==="string" ? d.note : "", next:d.next };
        if(res.status===429) return { text:BUSY(), fallback:true };
        var je = new Error("no stream"); je.noServer = res.status>=500 || res.status===404; throw je;
      }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = "", err = "", done = false, partial = false, src = "", note = "", next = null;
      var handle = function(line){
        if(line.indexOf("data:")!==0) return;
        var ev; try{ ev = JSON.parse(line.slice(5).trim()); }catch(e){ return; }
        if(!ev) return;
        if(ev.t==="delta" && typeof ev.text==="string"){ text += ev.text; onText(text); }
        else if(ev.t==="error"){ err = typeof ev.text==="string" ? busyText(ev.text, ev.wait) : ""; }
        else if(ev.t==="done"){ done = true; partial = !!ev.partial; src = ev.source || ""; note = typeof ev.note==="string" ? ev.note : ""; next = ev.next || null; }
      };
      while(!done){
        var r = await reader.read();
        if(r.done) break;
        buf += dec.decode(r.value, { stream:true }).replace(/\r/g,"");
        var i;
        while(!done && (i = buf.indexOf("\n\n"))>=0){ buf.slice(0,i).split("\n").forEach(handle); buf = buf.slice(i+2); }
      }
      if(!done && buf) buf.split("\n").forEach(handle);
      if(text) return { text:text, partial: partial || !done, source:src, note:note, next:next };
      if(err) return { text:err, fallback:true };
      return { text:TRY_AGAIN(), fallback:true };
    }catch(e){
      if(text) return { text:text, partial:true };   // keep what already arrived
      if(res && !e.noServer) return { text:TRY_AGAIN(), fallback:true };
      throw e;
    }finally{ to.done(); }
  }
  async function askJson(body){
    var to = withTimeout(ASK_TIMEOUT_MS);
    try{
      var res = await post(Object.assign({}, body, { stream:false }), to.signal);
      if(res.status===429) return { text:BUSY(), fallback:true };
      var d = await res.json();
      var a = (d && typeof d.answer==="string" && d.answer.trim()) || "";
      return a ? { text: d.retryAfter ? busyText(a, d.retryAfter) : a, fallback:!!d.fallback, source:d.source||"", note:typeof d.note==="string" ? d.note : "", next:d.next } : { text:TRY_AGAIN(), fallback:true };
    }finally{ to.done(); }
  }

  /* ---------- pacing (felipe-evals/PACING-RESEARCH.md) ----------
     Every answer, even one the phone or the shared cache already has, gets a short "thinking"
     pause and then a quick word-by-word reveal, so Felipe never looks instant or canned:
     - the dots show READ_MS after the question (as if Felipe read it first), with a short line
       saying what Felipe is checking (the bell schedule, the sports schedule...);
     - the pause is BASE_MS + Q_MS per question character + A_MS per answer character, give or
       take JITTER, kept between MIN_MS and MAX_MS (about SHORT_MS for a one-line reply), and REPEAT times
       that from a student's 4th answer on (experienced users find delays slower). Time already
       spent waiting on the network counts toward it, so a slow answer is never held back;
     - past STILL_MS the line says Felipe is still checking;
     - the answer fades in and its words appear at REVEAL_CPS characters a second, faster for a
       long answer so a whole reveal takes about REVEAL_MAX_MS at most. A tap shows it all.
     With reduced motion the pause stays, the dots stand still and the answer appears whole.
     Crisis replies never wait. Screen readers hear "Felipe is thinking", then the whole
     answer once (#askSay); the log itself is not a live region. */
  var PACE = { READ_MS:300, BASE_MS:700, Q_MS:8, A_MS:3, JITTER:0.1, MIN_MS:700, SHORT_MS:500, MAX_MS:2500, REPEAT:0.7,
    STILL_MS:4500, REVEAL_CPS:180, REVEAL_MAX_MS:900 };
  var answered=0;
  var RM = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function still(){ return !!(RM && RM.matches); }
  function raf(fn){ return typeof requestAnimationFrame==="function" ? requestAnimationFrame(fn) : setTimeout(fn,16); }
  // whole: a is the full answer (not just the first streamed words), so a one-liner can be quicker.
  function thinkMs(q, a, whole){
    var al = String(a||"").length;
    var t = (PACE.BASE_MS + PACE.Q_MS*String(q||"").length + PACE.A_MS*al) * (1 + PACE.JITTER*(2*Math.random()-1));
    if(answered>=3) t *= PACE.REPEAT;
    if(whole && al<40) return Math.round(Math.min(PACE.SHORT_MS + 100*Math.random(), t));
    return Math.round(Math.min(PACE.MAX_MS, Math.max(PACE.MIN_MS, t)));
  }
  var sayEl = document.getElementById("askSay");
  function say(text){
    if(!sayEl) return;
    sayEl.textContent = "";
    setTimeout(function(){ sayEl.textContent = text; }, 60);
  }
  // Keeps a growing bubble in view: follows it down, but never scrolls its first line away.
  function follow(el){
    var top = el.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 8;
    log.scrollTop = Math.min(top, log.scrollHeight - log.clientHeight);
  }
  function workLabel(c){
    var i = c && c.intent;
    if(c && c.needsAssignments && sgyOn()) return tr("Looking at your assignments","Revisando tus tareas");
    if(/^(?:period_now|time_left|bell_time|day_type|school_on|schedule)$/.test(i)) return tr("Checking the bell schedule","Revisando el horario");
    if(/^(?:next_game|sports)$/.test(i)) return tr("Checking the sports schedule","Revisando los partidos");
    if(/^(?:next_event|events)$/.test(i)) return tr("Checking the events calendar","Revisando los eventos");
    if(/^spirit/.test(i)) return tr("Checking spirit points","Revisando los puntos de espíritu");
    if(/^announcements/.test(i)) return tr("Reading the announcements","Leyendo los anuncios");
    if(i==="clubs") return tr("Looking through the clubs","Revisando los clubes");
    return "";
  }
  function thinking(c){
    var d=document.createElement("div"); d.className="askmsg bot asktyping"; d.setAttribute("aria-hidden","true"); d.hidden=true;
    d.innerHTML='<span class="askdots"><i></i><i></i><i></i></span>';
    var w=document.createElement("span"); w.className="askwork"; w.textContent=workLabel(c); d.appendChild(w);
    var stick=nearBottom();
    log.appendChild(d);
    var t1=setTimeout(function(){ d.hidden=false; if(stick) toBottom(); }, PACE.READ_MS);
    var t2=setTimeout(function(){ w.textContent=tr("Still checking…","Sigo revisando…"); }, PACE.STILL_MS);
    return { remove:function(){ clearTimeout(t1); clearTimeout(t2); d.remove(); } };
  }
  // A bot bubble whose words appear quickly; set() can be called again as more text streams in.
  function reveal(cls){
    var bub=document.createElement("div"); bub.className="askmsg bot askin"+(cls?" "+cls:"");
    var node=document.createTextNode(""); bub.appendChild(node);
    var stick=nearBottom(); log.appendChild(bub);
    var target="", shown=0, last=0, ticking=false, tick=0, ended=false, cb=null, fin=false;
    function cut(n){
      if(n>=target.length) return target.length;
      return Math.max(0, target.lastIndexOf(" ", n), target.lastIndexOf("\n", n));
    }
    function draw(){ node.nodeValue=unbold(target.slice(0, cut(Math.floor(shown)))); if(stick) follow(bub); }
    function done(){
      if(fin) return; fin=true;
      bub.replaceChild(rich(target), node);
      if(stick) follow(bub);
      if(cb) cb(bub);
    }
    function frame(){
      ticking=false;
      var ts=clock(), dt = last ? Math.min(100, ts-last) : 16; last=ts;
      var cps = Math.max(PACE.REVEAL_CPS, target.length*1000/PACE.REVEAL_MAX_MS, (target.length-shown)*1000/600);
      shown = Math.min(target.length, shown + cps*dt/1000);
      draw();
      if(shown<target.length) kick(); else { last=0; if(ended) done(); }
    }
    // A frame, or a timer when the browser pauses frames (a tab in the background).
    function kick(){
      if(ticking) return; ticking=true;
      var my=++tick, go=function(){ if(my===tick && ticking) frame(); };
      raf(go); setTimeout(go, 80);
    }
    bub.addEventListener("click", function(){ if(ended && !fin){ shown=target.length; draw(); done(); } });
    return {
      set:function(t){ target=plain(t); if(still()){ shown=target.length; draw(); } else kick(); },
      end:function(fn){ ended=true; cb=fn; if(shown>=target.length) done(); else kick(); }
    };
  }

  /* ---------- suggested next questions ---------- */
  // Two short ones that fit the answer just given; one the student passed over isn't offered again.
  var shownChips=[], passed={}, lastAsk=null;
  function nextQs(c){
    var i = c && c.intent;
    if(/^(?:period_now|time_left|bell_time|day_type|school_on|schedule)$/.test(i)) return [tr("When is lunch today?","¿A qué hora es el almuerzo hoy?"), tr("What's tomorrow's schedule?","¿Cuál es el horario de mañana?"), tr("When does school end today?","¿A qué hora termina la escuela hoy?")];
    if(/^(?:next_game|sports)$/.test(i)) return [tr("When is the next home game?","¿Cuándo es el próximo partido en casa?"), tr("What games are coming up?","¿Qué partidos vienen?")];
    if(/^(?:next_event|events)$/.test(i)) return [tr("What's happening this week?","¿Qué hay esta semana?"), tr("When is the next home game?","¿Cuándo es el próximo partido en casa?")];
    if(/^spirit/.test(i)) return [tr("Which class is winning?","¿Qué clase va ganando?"), tr("How do spirit points work?","¿Cómo funcionan los puntos de espíritu?")];
    if(/^announcements/.test(i)) return [tr("What's happening this week?","¿Qué hay esta semana?"), tr("What period is it?","¿Qué periodo es ahora?")];
    if(i==="clubs") return [tr("How do I join a club?","¿Cómo me uno a un club?"), tr("What's happening this week?","¿Qué hay esta semana?")];
    if(/^(?:assignments|planning|study|writing)$/.test(i) && sgyOn()) return [tr("What's due tomorrow?","¿Qué tengo para mañana?"), NATIVE || sgyNoAI() ? tr("What's due this week?","¿Qué tengo pendiente esta semana?") : tr("Help me plan my week","Ayúdame a planear mi semana")];
    return [];
  }
  function showChips(list){
    chips.innerHTML=""; shownChips=list.slice();
    list.forEach(function(q){
      var b=document.createElement("button"); b.type="button"; b.className="askchip askin"; b.textContent=q;
      b.addEventListener("click", function(){
        shownChips=[]; input.value=q; ask();
        // On a phone, focusing the box would pop the keyboard over the answer.
        if(input && !(window.matchMedia && matchMedia("(pointer: coarse)").matches)) input.focus();
      });
      chips.appendChild(b);
    });
    chips.hidden=!list.length;
  }
  // nxt: follow-ups that came with the answer itself (they fit it best); otherwise by topic.
  function followUps(c, q, nxt){
    if(!chips || queue.length) return;
    lastAsk={ c:c, q:q, lang:fhLang };
    var ql=String(q||"").trim().toLowerCase();
    var own=(Array.isArray(nxt) ? nxt : []).filter(function(x){ return typeof x==="string" && x.trim(); }).map(function(x){ return x.trim().slice(0,80); });
    var list=(own.length ? own : nextQs(c)).filter(function(x){ return x.toLowerCase()!==ql && !passed[x]; }).slice(0,2);
    var stick=nearBottom();
    showChips(list);
    if(stick) toBottom();
  }

  /* ---------- one question ---------- */
  // Crisis replies show at once. Everything else goes one at a time, in order, with the pacing
  // above; questions for the server are also at least 1.5 s apart. A question sent while
  // Felipe is still answering waits its turn instead of being dropped.
  function ask(){
    var q=(input.value||"").trim(); if(!q) return;
    q=q.slice(0,500);
    shownChips.forEach(function(x){ if(x!==q) passed[x]=true; }); shownChips=[];
    add(q,"me").classList.add("askin"); input.value="";
    if(chips) chips.hidden=true;
    var c=null;
    if(Core){ try{ c = Core.classify(q, { history:hist.slice(-HIST_TURNS), lang:fhLang }); }catch(e){ c = null; } }
    if(c && c.route==="crisis"){
      var lang=c.lang||fhLang;
      var cd=add(Core.crisisReply(lang, c.reason),"bot crisis"); crisisActions(cd, lang, c.reason);
      var said=cd.textContent;
      // Typed in one language with the app in the other: show the app's language too.
      if(lang!==fhLang){ var cd2=add(Core.crisisReply(fhLang, c.reason),"bot crisis"); crisisActions(cd2, fhLang, c.reason); said+=" "+cd2.textContent; }
      say(said); toBottom(); return;
    }
    queue.push({ q:q });
    pump();
  }
  function pump(){
    if(busy || !queue.length) return;
    run(queue.shift());
  }
  function done(c, q, ok, nxt){
    answered++;
    log.removeAttribute("aria-busy");
    busy=false;
    if(ok) followUps(c, q, nxt);
    pump();
  }
  // Classified when its turn comes, so a follow-up sees the answer before it.
  function run(job){
    var g=gen; // a sign-out starts a new chat; an answer still on its way is dropped
    busy=true;
    var q=job.q, t0=clock(), c=null;
    if(Core){ try{ c = Core.classify(q, { history:hist.slice(-HIST_TURNS), lang:fhLang }); }catch(e){ c = null; } }
    var lang = (c && c.lang) || fhLang;
    log.setAttribute("aria-busy","true");
    say(tr("Felipe is thinking","Felipe está pensando"));
    var th=thinking(c);
    var text=null, cls="", nxt=null;
    if(c && c.route==="cannot") text=Core.cannotReply(c.reason, lang);
    else if(c && c.route==="local"){
      var loc=null;
      try{ loc = Core.answerLocal(c.intent, c.resolved || q, appData(), lang); }catch(e){ loc = null; }
      if(loc && loc.text){ text=loc.text; cls="local"; nxt=loc.next; }
    }
    if(text!=null){
      setTimeout(function(){
        th.remove();
        if(g!==gen) return;
        var rv=reveal(cls); rv.set(text);
        rv.end(function(b){
          if(g!==gen) return;
          say(b.textContent);
          if(cls){ remember("user", q); remember("model", text); }
          done(c, q, true, nxt);
        });
      }, Math.max(0, thinkMs(q, text, true) - (clock()-t0)));
      return;
    }
    var gap = LLM_GAP_MS - (clock()-lastSend);
    setTimeout(function(){ if(g!==gen) return; lastSend=clock(); sendLlm(q, c, lang, th, t0, g); }, Math.max(0, gap));
  }

  // The server (Gemini, the shared cache, or an answer made from the data).
  function sendLlm(q, c, lang, th, t0, g){
    // Turns about signed-in Schoology data stay out of anything an AI may read.
    var turnsOf=function(all){ return hist.filter(function(h){ return all || !h.sgy; }).slice(-HIST_TURNS).map(function(h){ return { role:h.role, text:h.text }; }); };
    var history=turnsOf(false);
    // v:2 = this app shows the "fuller answers are back soon" note itself (once per visit).
    var body={ question:q, history:history, lang:lang, v:2 };
    if(NATIVE) body.ai = false;   // the iPhone app: answers from the school's data only, no AI
    if(cid && !NATIVE) body.client = cid; // the iOS app sends no id: its questions are never counted or kept
    if(c && c.needsAssignments && sgyOn()){
      var items = Core.pickAssignments(c.resolved || q, sgy.items);
      if(items.length){ body.context = { assignments: items }; lastAssign = items; }
    }else if(lastAssign && sgyOn() && hist.length && /\b(?:it|that|this|the (?:first|second|third|last|other) one|one|them|those|esa|eso|esta|la primera|la segunda)\b/i.test(q)){
      // A follow-up about the items sent last time ("summarize the first one") gets them again.
      body.context = { assignments: lastAssign };
    }else lastAssign = null;
    var own = !!(body.context && sgyNoAI());
    if(own){ body.ai = false; body.history = turnsOf(true); }
    var rv=null, latest="", timer=0, started=false, final=null;
    // The pause counts from the question; the first words decide how long it is.
    function schedule(t, whole){ if(!timer && !started) timer=setTimeout(begin, Math.max(0, thinkMs(q, t, whole) - (clock()-t0))); }
    function begin(){
      if(started || g!==gen) return; started=true; clearTimeout(timer);
      th.remove(); rv=reveal(""); rv.set(latest);
      if(final) close();
    }
    function onText(t){ if(g!==gen) return; latest=t; if(started) rv.set(t); else schedule(t); }
    function finish(r){
      if(g!==gen) return;
      final=r; latest=plain(r.text).trim() || TRY_AGAIN();
      if(started) close(); else schedule(latest, true);
    }
    function close(){
      var r=final, text=latest;
      rv.set(text);
      rv.end(function(b){
        if(g!==gen) return;
        if(r.partial){ var n=document.createElement("span"); n.className="asksrc"; n.textContent=tr("This answer was cut short. Please ask again.","Esta respuesta quedó incompleta. Vuelve a preguntar, por favor."); b.appendChild(n); }
        if(r.retry){
          var row=document.createElement("div"); row.className="askact";
          var again=document.createElement("button"); again.type="button"; again.className="btn"; again.textContent=tr("Try again","Intentar de nuevo");
          again.addEventListener("click", function(){ row.remove(); input.value=q; ask(); });
          row.appendChild(again); b.appendChild(row);
        }
        say(b.textContent);
        var ok = text && !r.fallback && !r.partial;
        if(ok){ remember("user", q, own); remember("model", text, own); }
        done(c, q, ok, r.next);
      });
    }
    askStream(body, onText)
      .catch(function(e){ if(e && e.noServer) return askJson(body); throw e; })
      .then(finish)
      .catch(function(){
        finish({ text:tr("Couldn't reach Felipe right now. Check your connection and try again, or look at the Schedule, Clubs and Sports tabs.","No pudimos comunicarnos con Felipe. Revisa tu conexión e inténtalo de nuevo, o mira las pestañas Horario, Clubes y Deportes."), fallback:true, retry:true });
      });
  }
  form.addEventListener("submit", function(e){ e.preventDefault(); ask(); });
})();

/* =====================================================
   iOS app only (NATIVE): reminders and the morning schedule note, as local notifications
   on the phone. Nothing is sent to a server. window.FHNative comes from ios-app/native/native.js.
===================================================== */
// The About panel's Felipe notice, for the iOS app (no AI there).
if(NATIVE){ const ad=document.querySelector(".askdis"); if(ad) ad.textContent="Felipe answers from the school's own information and can be out of date. Answers aren't monitored live.";
  const ai=document.getElementById("askInput"); if(ai){ ai.placeholder="Ask about bells, events, games, clubs…"; ai.setAttribute("data-ph-en", ai.placeholder); } }
if(NATIVE){ const fn=document.getElementById("felipeNotice"); if(fn) fn.textContent="In this app, Ask Felipe answers only from the school's own information: the bell schedule, school days, events, games, clubs, spirit points and announcements. It doesn't use AI. Questions it can't answer on your phone go to the ASB server, which reads the same school information and doesn't keep your messages. Please don't share private information with Felipe."; }
function remindLoad(){ try{ const v=JSON.parse(localStorage.getItem(REMIND_KEY)||"{}"); return v && typeof v==="object" ? v : {}; }catch(e){ return {}; } }
function remindSave(v){ try{ localStorage.setItem(REMIND_KEY, JSON.stringify(v)); }catch(e){} }
// A stable positive 31-bit id for an event (its name and start).
// Keyed on the name and the calendar day, so the Home and Sports cards for one game match.
function remindId(e){ const d=e.at||e.when; const k=String(e.name)+"|"+(d?d.getFullYear()+"-"+(d.getMonth()+1)+"-"+d.getDate():""); let h=7; for(let i=0;i<k.length;i++){ h=(h*31+k.charCodeAt(i))|0; } return (Math.abs(h)%1999999999)+1; }
// One hour before it starts; for things that start in the morning (or have no real time),
// 7:30 AM that day.
function remindAt(e){
  const start = e.at || e.when; if(!start) return null;
  const morning = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 7, 30);
  const mins = start.getHours()*60+start.getMinutes();
  return mins < 9*60 ? morning : new Date(Math.max(start.getTime()-3600000, morning.getTime()));
}
function remindBtnHtml(e){
  const at = remindAt(e); if(!at || at.getTime() < Date.now()+60000) return "";
  const id = remindId(e), on = !!remindLoad()[id];
  const when = at.toLocaleString(tr("en-US","es-US"), { weekday:"short", hour:"numeric", minute:"2-digit" });
  return '<button type="button" class="btn ghost remindbtn" data-remind="'+id+'" aria-pressed="'+on+'" aria-label="'+clubEsc((on?tr("Reminder set for ","Recordatorio para el "):tr("Remind me about ","Recordarme ")) + e.name)+'">'+
    BELL_ICO+'<span>'+clubEsc(on ? tr("Reminder set, ","Recordatorio, ")+when : tr("Remind me","Recordarme"))+'</span></button>';
}
// A Sports-tab game as a reminder item: the same name, day and start as its Home ticket, so
// both buttons share one reminder.
function gameRemindItem(g){
  const m=String(g.date||"").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(!m) return null;
  const t = sportTimeMin(g.time), bell = isBellGame(g);
  return { name: bell ? bellGameName(g) : gameName(g), when:new Date(+m[1],+m[2]-1,+m[3],8,0), time:g.time, loc:g.location, sports:true,
    at:new Date(+m[1],+m[2]-1,+m[3], t<9999?Math.floor(t/60):8, t<9999?t%60:0) };
}
function shareBtnHtml(e){
  const id = "s"+remindId(e); shareItems[id] = e;
  return '<button type="button" class="btn ghost remindbtn" data-share="'+id+'" aria-label="'+clubEsc(tr("Share ","Compartir ")+e.name)+'">'+SHARE_ICO+'<span>'+tr("Share","Compartir")+'</span></button>';
}
function nativeActions(e){
  if(!e) return "";
  return '<div class="nativeacts">'+remindBtnHtml(e)+shareBtnHtml(e)+'</div>';
}
function shareText(e){
  const d = (e.at||e.when).toLocaleDateString(tr("en-US","es-US"), { weekday:"long", month:"long", day:"numeric" });
  return [e.name, [d, e.time, e.loc].filter(Boolean).join(", ")].join("\n");
}
if(NATIVE){
  document.addEventListener("click", function(ev){
    const b = ev.target.closest && ev.target.closest("[data-share]"); if(!b || !window.FHNative) return;
    const e = shareItems[b.getAttribute("data-share")]; if(!e) return;
    FHNative.share({ title:e.name, text:shareText(e)+"\n", url:"https://www.fremontasb.org/events" });
  });
  document.addEventListener("click", async function(ev){
    const b = ev.target.closest && ev.target.closest("[data-remind]"); if(!b || !window.FHNative) return;
    const id = +b.getAttribute("data-remind"), saved = remindLoad();
    if(saved[id]){
      delete saved[id]; remindSave(saved); await FHNative.cancel([id]);
    } else {
      const e = findRemindEvent(id); if(!e) return;
      if(!(await FHNative.allowNotifications())){ remindDenied(b); return; }
      const at = remindAt(e);
      const timeTxt = [e.time, e.loc].filter(Boolean).join(", ");
      const ok = await FHNative.schedule([{ id:id, at:at, title:e.name, body: timeTxt ? timeTxt+"." : tr("Coming up today.","Hoy."), extra:{ view: e.sports ? "sports" : "home" } }]);
      if(!ok) return;
      saved[id] = { at: at.toISOString(), title: e.name }; remindSave(saved);
      FHNative.tap("success");
    }
    lastEventsHtml = ""; renderEvents();
    if(typeof renderSports==="function" && document.querySelector("#sportsBody [data-remind]")) renderSports();
    const again = document.querySelector('[data-remind="'+id+'"]'); if(again) again.focus();
  });
}
// The events on the Home list are rebuilt on each render, so a reminder button finds its
// event again by id from the same list renderEvents uses.
function findRemindEvent(id){
  const cands = [].concat(typeof EVENTS!=="undefined"?EVENTS:[], homeSportsItems||[], (sportsGames||[]).map(gameRemindItem).filter(Boolean));
  for(let i=0;i<cands.length;i++){ if(cands[i] && cands[i].when && remindId(cands[i])===id) return cands[i]; }
  return null;
}
function remindDenied(btn){
  let n = btn.parentNode.querySelector(".remindnote");
  if(!n){ n=document.createElement("p"); n.className="note remindnote"; n.setAttribute("role","status"); btn.parentNode.appendChild(n); }
  n.textContent = tr("Notifications are off for Firebird Hub. You can turn them on in the iPhone Settings app.","Las notificaciones están desactivadas para Firebird Hub. Puedes activarlas en la app Configuración del iPhone.");
}

/* Morning note: at 7:15 AM on each of the next 14 school days, "Today is a B day. Period 4
   starts at 8:30." Rebuilt at every launch and return, so schedule changes reach it. */
function dayScheduleFor(iso){
  if(!isClassDay(iso)) return null;
  const wd = isoWeekday(iso), k = SPECIAL_DAYS[iso] || (wd===1?"mon":(wd===2||wd===4)?"a":"b");
  const s = SCHEDULES[k]; if(!s) return null;
  const first = s.rows.find(function(r){ return !/staff only/i.test(r[0]); });
  const label = (k==="a"||k==="b") ? tr(k==="a"?"an A day":"a B day", k==="a"?"día A":"día B") : (k==="mon" ? tr("a regular Monday","un lunes normal") : tr(s.label, SCHED_LABEL_ES[k]||s.label));
  return { label:label, first:first };
}
async function scheduleMorningNotes(){
  if(!NATIVE || !window.FHNative) return;
  const pending = await FHNative.pendingIds();
  const old = pending.filter(function(id){ return id >= MORNING_BASE; });
  if(old.length) await FHNative.cancel(old);
  let on = false; try{ on = localStorage.getItem(MORNING_KEY)==="1"; }catch(e){}
  if(!on) return;
  const list = []; let iso = todayKeyPST();
  for(let i=0; i<40 && list.length<14; i++){
    const d = i===0 ? iso : isoAddDays(iso, i);
    if(d > SCHOOL_YEAR.last) break;
    const sch = dayScheduleFor(d); if(!sch || !sch.first) continue;
    const m = d.split("-");
    list.push({ id: MORNING_BASE + (+m[0]%10)*1000 + (+m[1])*40 + (+m[2]), at: new Date(+m[0], +m[1]-1, +m[2], 7, 15),
      title: tr("Today is ","Hoy es ")+sch.label,
      body: tr(periodName(sch.first[0])+" starts at "+sch.first[1]+".", periodName(sch.first[0])+" empieza a las "+sch.first[1]+"."),
      extra:{ view:"schedule" } });
  }
  await FHNative.schedule(list);
}
function renderMorningToggle(){
  const b = document.getElementById("morningToggle"); if(!b) return;
  let on = false; try{ on = localStorage.getItem(MORNING_KEY)==="1"; }catch(e){}
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.textContent = on ? tr("On","Activado") : tr("Off","Desactivado");
}
if(NATIVE){
  // The setting row lives only in the app: the website can't send notifications.
  const panel = document.querySelector(".setpanel");
  if(panel){
    const row = document.createElement("div"); row.className = "setrow";
    row.innerHTML = '<span class="setlabel" id="lblMorning">'+clubEsc(tr("Morning note","Aviso matutino"))+'</span>'+
      '<div class="segbtns"><button type="button" class="segbtn" id="morningToggle" aria-pressed="false" aria-labelledby="lblMorning morningToggle">Off</button></div>'+
      '<p class="note setnote">'+clubEsc(tr("At 7:15 AM on school days, a notification says which schedule runs today.","A las 7:15 AM en días de clase, una notificación te dice qué horario hay hoy."))+'</p>';
    panel.appendChild(row);
    row.querySelector("#morningToggle").addEventListener("click", async function(){
      let on = false; try{ on = localStorage.getItem(MORNING_KEY)==="1"; }catch(e){}
      if(!on && !(await FHNative.allowNotifications())){ remindDenied(this); return; }
      try{ localStorage.setItem(MORNING_KEY, on ? "0" : "1"); }catch(e){}
      renderMorningToggle(); scheduleMorningNotes();
    });
    renderMorningToggle();
  }
  // Drop reminders whose time has passed, then refresh the morning notes.
  (function(){ const v=remindLoad(), now=Date.now(); let ch=false; Object.keys(v).forEach(function(k){ if(!v[k] || Date.parse(v[k].at) < now){ delete v[k]; ch=true; } }); if(ch) remindSave(v); })();
  scheduleMorningNotes();
  document.addEventListener("fh:resume", function(){ if(Date.now()-lastLiveRefresh > 60000) refreshLive(); scheduleMorningNotes(); lastEventsHtml=""; renderEvents(); });
}

