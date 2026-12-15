// Mocks api.schoology.com and runs the full sign-in + data flow through both handlers.
process.env.SCHOOLOGY_KEY = "ck"; process.env.SCHOOLOGY_SECRET = "cs";
const F = new URL("../FirebirdHub/api/", import.meta.url).href;
const auth = (await import(F + "schoology-auth.js")).default;
const data = (await import(F + "schoology.js")).default;
const assert = (c, m) => { if(!c){ console.error("FAIL", m); process.exitCode = 1; } else console.log("ok ", m); };

const seen = new Set();
const d = (n) => { const t = new Date(Date.now() + n*86400000); return t.toISOString().slice(0,10); };
globalThis.fetch = async (url, opts = {}) => {
  const h = opts.headers.Authorization;
  const m = Object.fromEntries([...h.matchAll(/(\w+)="([^"]*)"/g)].map(x => [x[1], decodeURIComponent(x[2])]));
  const key = m.oauth_nonce + m.oauth_timestamp; if(seen.has(key)) return new Response("dup", { status: 401 }); seen.add(key);
  const u = new URL(url), p = u.pathname;
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
  if(p === "/v1/oauth/request_token"){
    if(m.oauth_signature !== "cs&" || m.oauth_consumer_key !== "ck") return new Response("bad sig", { status: 401 });
    return new Response("oauth_token=RT1&oauth_token_secret=RS1");
  }
  if(p === "/v1/oauth/access_token"){
    if(m.oauth_token !== "RT1" || m.oauth_signature !== "cs&RS1") return new Response("bad", { status: 401 });
    return new Response("oauth_token=AT1&oauth_token_secret=AS1");
  }
  if(m.oauth_token !== "AT1" || m.oauth_signature !== "cs&AS1") return new Response("unauth", { status: 401 });
  if(p === "/v1/users/me") return new Response("", { status: 303, headers: { location: "https://api.schoology.com/v1/users/777" } });
  if(p === "/v1/users/777") return J({ id: 777, name_first: "Ana", name_last: "Lee", name_display: "Ana Lee", primary_email: "alee123@student.fuhsd.org" });
  if(p === "/v1/users/777/sections") return J({ section: [{ id: "11", course_title: "Chemistry", section_title: "P3" }, { id: "12", course_title: "English 10", section_title: "P1" }] });
  if(p === "/v1/users/777/grades"){
    const ts = n => Math.floor((Date.now() + n*86400000)/1000);
    const chemWork = [
      { assignment_id: 501, grade: 18, max_points: 20, timestamp: ts(-2), exception: 0, category_id: 91 },
      { assignment_id: 502, grade: null, max_points: 10, exception: 3, category_id: 91 },
      { assignment_id: 504, grade: 46, max_points: 50, timestamp: ts(-30), exception: 0, category_id: 92 },
      { assignment_id: 505, grade: 9, max_points: 10, timestamp: ts(-40), exception: 0, category_id: 91 },
      { assignment_id: 506, grade: 38, max_points: 50, timestamp: ts(-14), exception: 0, category_id: 92 },
      { assignment_id: 507, grade: 10, max_points: 10, timestamp: ts(-50), exception: 0, category_id: 91 },
      { assignment_id: 508, grade: 48, max_points: 50, timestamp: ts(-60), exception: 0, category_id: 92 }];
    return J({ section: [
    { section_id: "11", period: [{ period_id: "p1", period_title: "Semester 1", assignment: chemWork }],
      final_grade: [{ period_id: "p1", grade: 91.256 }],
      grading_category: [{ id: 91, title: "Homework", weight: 30 }, { id: 92, title: "Tests", weight: 70 }] },
    { section_id: "12", period: [{ period_id: "p1", period_title: "Semester 1", assignment: [
      { assignment_id: 602, grade: 42, max_points: 50, timestamp: ts(-5), exception: 0, category_id: 0 },
      { assignment_id: 603, grade: 85, max_points: 100, timestamp: ts(-25), exception: 0, category_id: 0 }] }], final_grade: [{ period_id: "p1", grade: 84 }] }] });
  }
  if(p === "/v1/sections/11/assignments") return J({ assignment: [
    { id: 501, title: "Lab 4", due: d(-3) + " 23:59:00", type: "assignment" },
    { id: 502, title: "Stoich worksheet", due: d(-1) + " 23:59:00", type: "assignment" },
    { id: 504, title: "Unit 2 Test", due: d(-30) + " 08:00:00" }, { id: 505, title: "Lab 3", due: d(-40) + " 23:59:00" },
    { id: 506, title: "Unit 2.5 Quiz", due: d(-14) + " 08:00:00" }, { id: 507, title: "Lab 2", due: d(-50) + " 23:59:00" },
    { id: 508, title: "Unit 1 Test", due: d(-60) + " 08:00:00" },
    { id: 503, title: "Unit 3 Test", due: d(2) + " 08:30:00", type: "assessment", max_points: 50, grading_category: 92, description: "<p>Bring a calculator</p>", web_url: "https://fuhsd.schoology.com/assignment/503" }] });
  if(p === "/v1/sections/12/assignments") return J({ assignment: [{ id: 601, title: "Essay draft", due: d(5) + " 23:59:00", type: "assignment", max_points: 50 }, { id: 602, title: "Poetry analysis", due: d(-5) }, { id: 603, title: "Book report", due: d(-25) }] });
  return J({}, 404);
};

function mockRes(){
  const r = { headers: {}, statusCode: 200, body: null,
    setHeader(k, v){ this.headers[k.toLowerCase()] = v; }, writeHead(s, h){ this.statusCode = s; Object.entries(h||{}).forEach(([k,v]) => this.setHeader(k, v)); },
    status(s){ this.statusCode = s; return this; }, json(o){ this.body = o; }, end(){} };
  return r;
}
const host = { host: "firebirdhub.vercel.app" };

let r = mockRes(); await auth({ method: "GET", query: { start: "1" }, headers: host }, r);
assert(r.statusCode === 302 && r.headers.location.startsWith("https://fuhsd.schoology.com/oauth/authorize?oauth_token=RT1&oauth_callback=https%3A%2F%2Ffirebirdhub.vercel.app%2Fapi%2Fschoology-auth"), "start redirects to Schoology authorize");
const cookie = r.headers["set-cookie"].split(";")[0];
assert(/HttpOnly/.test(r.headers["set-cookie"]) && /Secure/.test(r.headers["set-cookie"]), "request-token cookie is HttpOnly+Secure");

r = mockRes(); await auth({ method: "GET", query: { oauth_token: "RT1" }, headers: { ...host, cookie } }, r);
assert(r.statusCode === 302 && /^https:\/\/firebirdhub\.vercel\.app\/#sgyauth=[\w-]+$/.test(r.headers.location), "callback returns sealed token to app");
const token = r.headers.location.split("sgyauth=")[1];
assert(!token.includes("AT1") && !Buffer.from(token, "base64url").toString().includes("AT1"), "token is sealed, not readable");

r = mockRes(); await auth({ method: "GET", query: { oauth_token: "RT1" }, headers: host }, r);
assert(/sgyautherr=expired/.test(r.headers.location), "callback without cookie fails safely");

r = mockRes(); await data({ method: "POST", headers: { origin: "https://firebirdhub.vercel.app" }, body: { token, profile: true } }, r);
const b = r.body;
assert(r.statusCode === 200 && b.ok, "data call ok");
assert(b.profile && b.profile.name === "Ana Lee" && b.profile.email === "alee123@student.fuhsd.org", "profile from users/me (303 re-signed)");
assert(b.items.map(i => i.title).join("|") === "Unit 3 Test|Essay draft", "only upcoming items, sorted: " + b.items.map(i=>i.title));
assert(b.items[0].type === "quiz" && b.items[0].time === "8:30 AM" && b.items[0].desc === "Chemistry · Bring a calculator", "item fields");
const chem = b.grades.find(g => g.course === "Chemistry");
assert(chem && chem.pct === 91.26 && chem.categories.length === 2 && chem.upcoming.length === 1 && chem.missing === 1 && chem.recent.find(w=>w.title==="Lab 4").pct === 90, "grades with titles, pct, missing");
assert(b.grades.length === 2, "two classes graded");

r = mockRes(); await data({ method: "POST", headers: {}, body: { token: token.slice(0, -4) + "AAAA" } }, r);
assert(r.statusCode === 404 && r.body.error === "dead-link", "tampered token rejected");

// The app shows "Sign in with Schoology" only when the server says a key is set.
r = mockRes(); await auth({ method: "GET", query: { ready: "1" }, headers: host }, r);
assert(r.statusCode === 200 && r.body.ready === true && !JSON.stringify(r.body).includes("ck"), "ready: true with a key, and the key isn't in the answer");
delete process.env.SCHOOLOGY_KEY;
r = mockRes(); await auth({ method: "GET", query: { ready: "1" }, headers: host }, r);
assert(r.body.ready === false, "ready: false without a key");
r = mockRes(); await auth({ method: "GET", query: { start: "1" }, headers: host }, r);
assert(/sgyautherr=setup/.test(r.headers.location), "start without a key goes back with setup");
console.log(JSON.stringify(b.grades[0], null, 0).slice(0, 300));
