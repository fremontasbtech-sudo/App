/**
 * "Sign in with Schoology" (three-legged OAuth 1.0a), the way Bessy and StudyBuddy connect.
 *
 * GET /api/schoology-auth?start=1[&return=<app origin>]
 *   → gets a request token, keeps its secret in a sealed 10-minute cookie, and sends the student
 *     to https://fuhsd.schoology.com/oauth/authorize (Schoology's own page, via school Google SSO).
 * GET /api/schoology-auth?oauth_token=…   (Schoology sends the student back here)
 *   → trades the request token for the student's access token, seals it, and returns to the app
 *     at <origin>/#sgyauth=<sealed>. On failure: <origin>/#sgyautherr=<denied|setup|failed|expired>.
 * GET /api/schoology-auth?ready=1
 *   → { ready: true|false }: whether a Schoology API key is set. The app shows the button only then.
 * Nothing about the student is stored on the server.
 */
import { configured, DOMAIN, tokenCall, me, seal, unseal } from "./_schoology/oauth.js";

const COOKIE = "fh_sgy_rt";
const HOME = "https://firebirdhub.vercel.app";
// marker/build.mjs adds the review copy's addresses to this list when that project builds.
const ALLOWED_ORIGINS = [HOME, "https://app-sigma-woad-53.vercel.app"];
// The address this request came to (a preview deployment, or localhost while testing).
function selfOrigin(req){
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  if(/^localhost(:\d{2,5})?$/.test(host)) return "http://" + host;
  const o = "https://" + host;
  return ALLOWED_ORIGINS.includes(o) || /^[a-z0-9-]+\.vercel\.app$/.test(host) ? o : HOME;
}
// A student is only ever sent back to an address on the list, or to the one they started from.
function okOrigin(o, self){ return ALLOWED_ORIGINS.includes(o) || o === self; }
function cookies(req){
  const out = {};
  String(req.headers.cookie || "").split(";").forEach(c => { const i = c.indexOf("="); if(i > 0) out[c.slice(0, i).trim()] = c.slice(i + 1).trim(); });
  return out;
}
function setCookie(res, value, maxAge, secure){
  res.setHeader("Set-Cookie", COOKIE + "=" + value + "; Path=/api; HttpOnly; SameSite=Lax; Max-Age=" + maxAge + (secure ? "; Secure" : ""));
}
function back(res, origin, frag){
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.writeHead(302, { Location: origin + "/#" + frag });
  res.end();
}

export default async function handler(req, res){
  if(req.method !== "GET"){ res.status(405).json({ ok: false, error: "GET only" }); return; }
  const self = selfOrigin(req), secure = self.startsWith("https:");
  const q = req.query || {};

  if(q.ready){ res.setHeader("Cache-Control", "no-store"); res.status(200).json({ ready: configured() }); return; }

  if(q.start){
    const ret = okOrigin(String(q.return || ""), self) ? String(q.return) : self;
    if(!configured()){ back(res, ret, "sgyautherr=setup"); return; }
    try{
      const rt = await tokenCall("/oauth/request_token", "", "");
      setCookie(res, seal({ t: rt.token, s: rt.secret, r: ret, at: Date.now() }), 600, secure);
      const cb = self + "/api/schoology-auth";
      res.setHeader("Cache-Control", "no-store");
      res.writeHead(302, { Location: "https://" + DOMAIN + "/oauth/authorize?oauth_token=" + encodeURIComponent(rt.token) +
        "&oauth_callback=" + encodeURIComponent(cb) });
      res.end();
    }catch(e){
      console.error("schoology request_token failed:", e.status || "", String(e.message || "").slice(0, 160));
      back(res, ret, "sgyautherr=" + (e.status === 401 ? "setup" : "failed"));
    }
    return;
  }

  // Callback from Schoology.
  const st = unseal(cookies(req)[COOKIE]);
  setCookie(res, "", 0, secure);
  const ret = st && okOrigin(st.r, self) ? st.r : self;
  if(!st || Date.now() - (st.at || 0) > 15 * 60 * 1000){ back(res, ret, "sgyautherr=expired"); return; }
  if(q.oauth_token && String(q.oauth_token) !== st.t){ back(res, ret, "sgyautherr=expired"); return; }
  if(q.denied || q.error){ back(res, ret, "sgyautherr=denied"); return; }
  try{
    const at = await tokenCall("/oauth/access_token", st.t, st.s);
    const who = await me(at.token, at.secret);
    if(!who.uid){ back(res, ret, "sgyautherr=failed"); return; }
    back(res, ret, "sgyauth=" + seal({ t: at.token, s: at.secret, u: who.uid, v: 1 }));
  }catch(e){
    console.error("schoology access_token failed:", e.status || "", String(e.message || "").slice(0, 160));
    // Schoology answers 401 when the student pressed Deny (the request token was never approved).
    back(res, ret, "sgyautherr=" + (e.status === 401 ? "denied" : "failed"));
  }
}
