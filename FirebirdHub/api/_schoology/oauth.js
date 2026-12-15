/**
 * Schoology API access for a student who signed in with Schoology (three-legged OAuth 1.0a).
 *
 * This is how Bessy, StudyBuddy and similar apps read assignments and grades: the app holds one
 * Schoology API consumer key, each student approves it on Schoology's own sign-in page, and the
 * app then calls api.schoology.com as that student. The iCal link the app used before only
 * carries calendar entries, never grades, and needs a manual copy-paste.
 *
 * Env (firebirdhub Vercel project):
 *   SCHOOLOGY_KEY, SCHOOLOGY_SECRET  consumer key and secret of an app made inside FUHSD (My Developer
 *                                    Apps), not a personal /api key: those read only their owner's data
 *   SCHOOLOGY_DOMAIN                 optional, default fuhsd.schoology.com
 *   SGY_TOKEN_KEY                    optional extra secret for sealing tokens (else derived from SCHOOLOGY_SECRET)
 *
 * The student's access token never sits in plain text in the browser: the server seals it with
 * AES-256-GCM and the app keeps only the sealed blob, which is useless without the server key.
 */
import crypto from "node:crypto";

export const API = "https://api.schoology.com/v1";
export const DOMAIN = (process.env.SCHOOLOGY_DOMAIN || "fuhsd.schoology.com").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
export function configured(){ return !!(process.env.SCHOOLOGY_KEY && process.env.SCHOOLOGY_SECRET); }

const enc = encodeURIComponent;
function nonce(){ return crypto.randomBytes(12).toString("hex"); }

// PLAINTEXT signature (allowed by Schoology over HTTPS; the same scheme schoolopy uses).
export function authHeader(token, tokenSecret){
  const key = process.env.SCHOOLOGY_KEY || "", secret = process.env.SCHOOLOGY_SECRET || "";
  const p = [
    ["realm", "Schoology API"],
    ["oauth_consumer_key", key],
    ["oauth_nonce", nonce()],
    ["oauth_signature_method", "PLAINTEXT"],
    ["oauth_timestamp", String(Math.floor(Date.now() / 1000))],
    ["oauth_token", token || ""],
    ["oauth_version", "1.0"],
    ["oauth_signature", enc(secret) + "&" + enc(tokenSecret || "")]
  ];
  return "OAuth " + p.map(([k, v]) => k + '="' + (k === "realm" ? v : enc(v)) + '"').join(", ");
}

// GET as the student. Schoology answers some calls (users/me) with a 303; each hop must be
// signed again with a fresh nonce/timestamp or it fails with "Duplicate timestamp/nonce".
export async function sgyGet(path, token, tokenSecret, { timeoutMs = 9000 } = {}){
  let url = /^https:/.test(path) ? path : API + path;
  for(let hop = 0; hop < 3; hop++){
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let r;
    try{
      r = await fetch(url, { redirect: "manual", signal: ctrl.signal,
        headers: { Authorization: authHeader(token, tokenSecret), Accept: "application/json" } });
    } finally { clearTimeout(timer); }
    if(r.status >= 300 && r.status < 400 && r.headers.get("location")){
      const next = new URL(r.headers.get("location"), url).toString();
      if(!/^https:\/\/api\.schoology\.com\//i.test(next)) throw Object.assign(new Error("bad redirect"), { status: 502 });
      url = next; continue;
    }
    if(!r.ok){ const e = new Error("schoology " + r.status); e.status = r.status; throw e; }
    const text = await r.text();
    try{ return JSON.parse(text); }catch(e){ return {}; }
  }
  throw Object.assign(new Error("too many redirects"), { status: 502 });
}

// OAuth token endpoints answer form-encoded: oauth_token=…&oauth_token_secret=…
export async function tokenCall(path, token, tokenSecret){
  const r = await fetch(API + path, { headers: { Authorization: authHeader(token, tokenSecret) } });
  const text = await r.text();
  if(!r.ok){ const e = new Error("schoology " + r.status + " " + text.slice(0, 120)); e.status = r.status; throw e; }
  const q = new URLSearchParams(text.trim());
  const t = q.get("oauth_token"), s = q.get("oauth_token_secret");
  if(!t || !s){ const e = new Error("no token in reply"); e.status = 502; throw e; }
  return { token: t, secret: s };
}

/* ---------- sealing (AES-256-GCM) ---------- */
function sealKey(){
  return crypto.createHash("sha256").update("fh-sgy-v1:" + (process.env.SGY_TOKEN_KEY || process.env.SCHOOLOGY_SECRET || "")).digest();
}
export function seal(obj){
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", sealKey(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
export function unseal(str){
  try{
    const buf = Buffer.from(String(str || ""), "base64url");
    if(buf.length < 29 || buf.length > 4096) return null;
    const d = crypto.createDecipheriv("aes-256-gcm", sealKey(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"));
  }catch(e){ return null; }
}

/* ---------- reading a student's classes, assignments and grades ---------- */
const TZ = "America/Los_Angeles";
const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
function ptToday(offsetDays = 0){
  const p = {}; fmt.formatToParts(new Date(Date.now() + offsetDays * 86400000)).forEach(x => { p[x.type] = x.value; });
  return p.year + "-" + p.month + "-" + p.day;
}
// Pacific wall time → ISO instant.
function ptToISO(date, hh, mm){
  const guess = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), hh, mm));
  const p = {}; fmt.formatToParts(guess).forEach(x => { p[x.type] = x.value; });
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return new Date(guess.getTime() + (guess.getTime() - shown)).toISOString();
}
function timeText(hh, mm){ return (hh % 12 || 12) + ":" + String(mm).padStart(2, "0") + " " + (hh < 12 ? "AM" : "PM"); }
function plain(html){
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}
function short(s, n){ s = plain(s); return s.length > n ? s.slice(0, n - 3).replace(/\s+\S*$/, "") + "…" : s; }
function typeOf(a){
  const t = String(a.type || "").toLowerCase();
  if(t === "discussion") return "discussion";
  if(/^assessment/.test(t) || t === "quiz" || /\b(test|quiz|exam|midterm|final)\b/i.test(a.title || "")) return "quiz";
  return "assignment";
}
const num = v => (v === null || v === undefined || v === "" || isNaN(+v)) ? null : +v;

async function allPages(path, key, tok, sec, max = 600){
  const out = [];
  for(let start = 0; start < max; start += 200){
    const j = await sgyGet(path + (path.includes("?") ? "&" : "?") + "start=" + start + "&limit=200", tok, sec);
    const list = Array.isArray(j[key]) ? j[key] : [];
    out.push(...list);
    if(list.length < 200 || !(j.links && j.links.next)) break;
  }
  return out;
}

export async function me(tok, sec){
  const u = await sgyGet("/users/me", tok, sec);
  return { uid: String(u.id || u.uid || ""), name: String(u.name_display || [u.name_first, u.name_last].filter(Boolean).join(" ") || ""),
    first: String(u.name_first_preferred || u.name_first || ""), email: String(u.primary_email || "") };
}

export async function studentData(tok, sec, uid, { daysAhead = 60 } = {}){
  const today = ptToday(0), last = ptToday(daysAhead), recentFrom = ptToday(-21);
  const [secJ, gradeJ] = await Promise.all([
    sgyGet("/users/" + uid + "/sections", tok, sec),
    sgyGet("/users/" + uid + "/grades", tok, sec).catch(() => ({}))
  ]);
  const sections = (Array.isArray(secJ.section) ? secJ.section : []).map(s => ({
    id: String(s.id), course: plain(s.course_title || ""), section: plain(s.section_title || "")
  })).filter(s => s.id);

  const perSection = await Promise.all(sections.map(s =>
    allPages("/sections/" + s.id + "/assignments", "assignment", tok, sec).then(list => ({ s, list })).catch(() => ({ s, list: [] }))));

  const items = [], titles = {};
  perSection.forEach(({ s, list }) => {
    list.forEach(a => {
      const id = String(a.id || "");
      if(id) titles[id] = { title: plain(a.title || ""), due: String(a.due || ""), url: a.web_url || "" };
      const m = String(a.due || "").match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/);
      if(!m || !a.title) return;
      const date = m[1];
      if(date < today || date > last) return;
      const hh = m[2] ? +m[2] : 0, mm = m[3] ? +m[3] : 0, allDay = !m[2] || (hh === 0 && mm === 0);
      const url = /^https:\/\/[a-z0-9-]+\.schoology\.com\//i.test(a.web_url || "") ? a.web_url
        : "https://" + DOMAIN + "/assignment/" + id;
      const desc = short(a.description, 200);
      items.push({ id, title: plain(a.title).slice(0, 200), type: typeOf(a), date, time: allDay ? "" : timeText(hh, mm), allDay,
        start: allDay ? date : ptToISO(date, hh, mm), url, course: s.course,
        desc: (s.course ? s.course + (desc ? " · " : "") : "") + desc });
    });
  });
  items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.allDay !== b.allDay ? (a.allDay ? -1 : 1) : (a.start < b.start ? -1 : 1));

  // Grades: per section, Schoology's own grade for the latest graded period, every graded item
  // (for the trend graph and what-if), grading categories with weights, and ungraded upcoming work.
  const byId = {}; sections.forEach(s => { byId[s.id] = s; });
  const gradeSecs = Array.isArray(gradeJ.section) ? gradeJ.section : [];
  // Categories usually come with the grades; otherwise ask the section.
  const cats = await Promise.all(gradeSecs.map(g => {
    const inline = Array.isArray(g.grading_category) ? g.grading_category : null;
    if(inline && inline.length) return inline;
    return sgyGet("/sections/" + g.section_id + "/grading_categories", tok, sec)
      .then(j => Array.isArray(j.grading_category) ? j.grading_category : []).catch(() => []);
  }));
  const grades = gradeSecs.map((g, gi) => {
    const s = byId[String(g.section_id)] || { id: String(g.section_id), course: "", section: "" };
    const periods = Array.isArray(g.period) ? g.period : [];
    const finals = (Array.isArray(g.final_grade) ? g.final_grade : []).filter(f => num(f.grade) !== null);
    // Prefer the last period with a grade (Schoology lists them oldest first).
    const fin = finals.length ? finals[finals.length - 1] : null;
    const period = fin ? periods.find(p => String(p.period_id) === String(fin.period_id)) : periods[periods.length - 1];
    const inPeriod = period ? [period] : periods;
    const categories = cats[gi].map(c => ({ id: String(c.id), title: plain(c.title || "Category"), weight: num(c.weight) || 0 }))
      .filter(c => c.id);
    const seen = new Set(), work = [];
    inPeriod.forEach(p => (Array.isArray(p.assignment) ? p.assignment : []).forEach(a => {
      const score = num(a.grade), max = num(a.max_points), ex = String(a.exception || "0");
      if(score === null && ex === "0") return;
      const id = String(a.assignment_id); seen.add(id);
      const t = titles[id] || {};
      work.push({ id, title: t.title || "Assignment", score, max, cat: String(a.category_id || ""),
        pct: score !== null && max ? Math.round(score / max * 1000) / 10 : null,
        missing: ex === "3", excused: ex === "1", incomplete: ex === "2",
        graded: a.timestamp ? new Date(+a.timestamp * 1000).toISOString() : "", due: (t.due || "").slice(0, 10) });
    }));
    work.sort((a, b) => ((b.graded || b.due) > (a.graded || a.due) ? 1 : -1));
    const list = (perSection.find(x => x.s.id === s.id) || { list: [] }).list;
    const upcoming = list.filter(a => !seen.has(String(a.id)) && num(a.max_points) && String(a.due || "").slice(0, 10) >= today)
      .map(a => ({ id: String(a.id), title: plain(a.title || ""), max: num(a.max_points), cat: String(a.grading_category || ""), due: String(a.due || "").slice(0, 10) }))
      .sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 25);
    const pct = fin ? Math.round(num(fin.grade) * 100) / 100 : null;
    return { sectionId: s.id, course: s.course || "Class", section: s.section, pct,
      period: period ? plain(period.period_title || "") : "", categories, work: work.slice(0, 250), upcoming,
      recent: work.slice(0, 8), missing: work.filter(w => w.missing).length };
  }).filter(g => g.pct !== null || g.work.length);
  grades.sort((a, b) => a.course.localeCompare(b.course));

  return { items: items.slice(0, 150), grades, sections: sections.length, recentFrom };
}
