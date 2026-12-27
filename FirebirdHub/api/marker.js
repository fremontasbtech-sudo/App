/**
 * Review comments for the public review copy of Firebird Hub (Vercel serverless function).
 *
 * Lives in the real app too (Vercel finds functions before the build step), but it answers only
 * where env MARKER is "on", which only the review project (firebirdhub-review) has. Everywhere
 * else it is a plain 404.
 *
 * Every comment is a GitHub issue on the App repo with the label "marker". The issue body holds
 * a readable summary plus a hidden JSON block (what was clicked, the page, the screen size), so
 * Claude can find the element and fix it. Closing the issue as completed marks the pin done;
 * closing it as "not planned" removes it from the page.
 *
 * Anyone with the link can comment. There is no sign-in, so:
 *  - a new comment gets a random edit key that only that browser keeps; editing or deleting needs it;
 *  - text is capped and each IP may post 12 comments per 10 minutes (per warm instance);
 *  - the GitHub token stays here (env GITHUB_TOKEN, issues read/write on the App repo).
 *
 * GET              { notes:[...] }
 * POST   {kind,what,why,fix,name,page,target}          201 { note, key }
 * PATCH  ?n=12  header x-edit-key  {kind,what,why,fix,target}   200 { note }
 * DELETE ?n=12  header x-edit-key                                200 { ok:true }
 */
import crypto from "node:crypto";

const REPO = process.env.MARKER_REPO || "fremontasbtech-sudo/App";
const LABEL = "marker";
const KINDS = ["edit", "bug", "keep"];
const KIND_NAME = { edit: "Edit", bug: "Bug", keep: "Keep" };
const MAX_TEXT = 2000;
const POSTS_PER_WINDOW = 12;
const WINDOW_MS = 10 * 60 * 1000;
const posts = new Map();
let cache = { at: 0, notes: null };

const EDITS_PER_WINDOW = 40;
const FRESH_MS = 3000; // even ?fresh=1 asks GitHub at most this often

/* ---------- the issue body (also used by marker/notes.mjs) ---------- */
const META_START = "<!-- marker-meta\n", META_END = "\n-->";
// The hidden block. < > @ are written as JSON escapes, so no text in it can end the block early.
export function packMeta(meta) {
  const json = JSON.stringify(meta).replace(/[<>@]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return META_START + json + META_END;
}
// The block is always the last one in the body, whatever the comment text says.
function findMeta(body) {
  const s = String(body || "").replace(/\r\n/g, "\n");
  const a = s.lastIndexOf(META_START), b = a < 0 ? -1 : s.indexOf(META_END, a);
  return b < 0 ? null : { before: s.slice(0, a), json: s.slice(a + META_START.length, b), after: s.slice(b + META_END.length) };
}
export function readMeta(body) {
  const f = findMeta(body);
  if (!f) return null;
  // Older comments wrote "-->" as "--\>".
  try { return JSON.parse(f.json.replace(/--\\>/g, "-->")); } catch { return null; }
}
export function replaceMeta(body, meta) {
  const f = findMeta(body);
  return f ? f.before + packMeta(meta) + f.after : String(body || "");
}
// Comment text is shown on GitHub exactly as typed: no links, images, mentions or HTML.
const plain = (s) => String(s).replace(/<!--/g, "<! --");
function block(s) {
  const text = plain(s), ticks = Math.max(2, ...(text.match(/`+/g) || []).map((x) => x.length));
  const fence = "`".repeat(ticks + 1);
  return fence + "text\n" + text + "\n" + fence;
}
const inline = (s) => "`" + (plain(s).replace(/`/g, "'").replace(/\s+/g, " ").trim() || "?") + "`";

function ip(req) {
  const h = req.headers || {};
  return String(h["x-vercel-forwarded-for"] || h["x-forwarded-for"] || h["x-real-ip"] || "unknown").split(",")[0].trim();
}
function limited(addr, max = POSTS_PER_WINDOW) {
  const now = Date.now();
  if (posts.size > 5000) posts.clear();
  const list = (posts.get(addr) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= max) { posts.set(addr, list); return true; }
  list.push(now); posts.set(addr, list);
  return false;
}
const clip = (s, n = MAX_TEXT) => String(s == null ? "" : s).slice(0, n).trim();
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

async function gh(path, opts = {}) {
  const r = await fetch("https://api.github.com/repos/" + REPO + path, {
    ...opts,
    headers: {
      Authorization: "Bearer " + process.env.GITHUB_TOKEN,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "firebird-hub-review",
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!r.ok) { const e = new Error("github " + r.status); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}

// Only the parts of the clicked element Claude needs; the browser sends more than that.
function cleanTarget(t) {
  if (!t || typeof t !== "object") return {};
  const out = {
    selector: clip(t.selector, 600), label: clip(t.label, 120), text: clip(t.text, 200), html: clip(t.html, 1000),
  };
  if (t.rect) out.rect = { x: +t.rect.x || 0, y: +t.rect.y || 0, w: +t.rect.w || 0, h: +t.rect.h || 0 };
  if (t.region) {
    out.region = { x: +t.region.x || 0, y: +t.region.y || 0, w: +t.region.w || 0, h: +t.region.h || 0 };
    const r = t.region.rel; // the same area as fractions of the element, so it fits any screen size
    if (r) out.region.rel = { fx: +r.fx || 0, fy: +r.fy || 0, fw: +r.fw || 0, fh: +r.fh || 0 };
  }
  if (t.dialog) out.dialog = clip(t.dialog, 120);
  if (t.styles && typeof t.styles === "object") out.styles = Object.fromEntries(Object.entries(t.styles).slice(0, 30).map(([k, v]) => [clip(k, 40), clip(v, 160)]));
  if (Array.isArray(t.rules)) out.rules = t.rules.slice(-14).map((r) => ({ file: clip(r.file, 80), selector: clip(r.selector, 200), ...(r.media ? { media: clip(r.media, 120) } : {}) }));
  return out;
}
function cleanPage(p) {
  if (!p || typeof p !== "object") return {};
  return {
    route: clip(p.route, 80) || "#/", url: clip(p.url, 300),
    viewport: p.viewport ? { w: +p.viewport.w || 0, h: +p.viewport.h || 0 } : undefined,
    scrollY: +p.scrollY || 0, dpr: +p.dpr || 1, ua: clip(p.ua, 200),
  };
}

function render(meta) {
  const t = meta.target || {}, p = meta.page || {};
  const lines = [
    `**${KIND_NAME[meta.kind] || "Edit"}** on ${inline(p.route || "#/")}${p.viewport ? ` (screen ${p.viewport.w}×${p.viewport.h})` : ""}${meta.name ? ` from ${inline(meta.name)}` : ""}`,
    "",
    meta.what && `**What:**\n${block(meta.what)}`,
    meta.why && `**Details:**\n${block(meta.why)}`,
    meta.fix && `**How it should be:**\n${block(meta.fix)}`,
    "",
    `Element: ${inline(t.selector || "?")}${t.text ? ` ${inline(t.text.slice(0, 90))}` : ""}`,
    "",
    "Left on the Firebird Hub review copy. Claude reads the block below to find the element.",
    "",
    packMeta(meta),
  ];
  return lines.filter((l) => typeof l === "string").join("\n");
}
function title(meta) {
  const s = (meta.what || meta.why || meta.fix || "comment").replace(/\s+/g, " ");
  return `[${KIND_NAME[meta.kind] || "Edit"}] ${s.length > 70 ? s.slice(0, 70) + "…" : s}`;
}
function parse(issue) {
  const meta = readMeta(issue.body);
  return meta ? { issue, meta } : null;
}
function toNote({ issue, meta }) {
  return {
    n: issue.number, created: issue.created_at, updated: issue.updated_at,
    status: issue.state === "closed" ? "done" : "open",
    kind: meta.kind, what: meta.what || "", why: meta.why || "", fix: meta.fix || "", name: meta.name || "",
    reply: meta.reply || "", page: meta.page || {}, target: meta.target || {},
  };
}

let loading = null, version = 0, failedAt = 0;
// A comment changed: a list that was already being read from GitHub is out of date, so it isn't kept.
function changed(notes) { version++; loading = null; cache = { at: notes ? cache.at : 0, notes: notes || null }; }
async function listNotes(fresh) {
  if (cache.notes && Date.now() - cache.at < (fresh ? FRESH_MS : 15000)) return cache.notes;
  // Requests that arrive together share one trip to GitHub.
  if (loading) return loading;
  if (Date.now() - failedAt < FRESH_MS) throw new Error("github failed just now");
  const run = loadNotes().catch((e) => { failedAt = Date.now(); throw e; }).finally(() => { if (loading === run) loading = null; });
  return (loading = run);
}
async function loadNotes() {
  const v = version;
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const batch = await gh(`/issues?labels=${LABEL}&state=all&per_page=100&page=${page}&sort=created&direction=asc`);
    for (const issue of batch) {
      if (issue.pull_request || issue.state_reason === "not_planned") continue;
      const p = parse(issue); if (p) out.push(toNote(p));
    }
    if (batch.length < 100) break;
  }
  if (v === version) cache = { at: Date.now(), notes: out };
  return out;
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  return {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const send = (code, body) => res.status(code).json(body);
  if (process.env.MARKER !== "on") return send(404, { error: "not-found" });
  if (!process.env.GITHUB_TOKEN) return send(503, { error: "not-set-up" });
  const n = Number((req.query && req.query.n) || 0);
  try {
    if (req.method === "GET") return send(200, { notes: await listNotes(req.query && req.query.fresh) });

    // Comments come from this copy's own pages only.
    const from = req.headers.origin;
    if (from) {
      let host = ""; try { host = new URL(from).host; } catch {}
      if (host !== String(req.headers["x-forwarded-host"] || req.headers.host || "")) return send(403, { error: "origin" });
    }
    const body = await readBody(req).catch(() => null);
    if (body === null) return send(400, { error: "bad-json" });

    if (req.method === "POST" && !n) {
      if (limited(ip(req))) return send(429, { error: "slow-down" });
      const meta = {
        kind: KINDS.includes(body.kind) ? body.kind : "edit",
        what: clip(body.what), why: clip(body.why), fix: clip(body.fix), name: clip(body.name, 60),
        page: cleanPage(body.page), target: cleanTarget(body.target), reply: "",
      };
      if (!meta.what && !meta.why && !meta.fix) return send(400, { error: "empty" });
      const key = crypto.randomBytes(18).toString("base64url");
      meta.keyHash = sha(key);
      const issue = await gh("/issues", { method: "POST", body: JSON.stringify({ title: title(meta), body: render(meta), labels: [LABEL] }) });
      const note = toNote({ issue, meta });
      changed(cache.notes && [...cache.notes.filter((x) => x.n !== note.n), note]);
      return send(201, { note, key });
    }

    if (n && (req.method === "PATCH" || req.method === "DELETE")) {
      if (limited("edit " + ip(req), EDITS_PER_WINDOW)) return send(429, { error: "slow-down" });
      const p = parse(await gh("/issues/" + n));
      if (!p || !(p.issue.labels || []).some((l) => l.name === LABEL)) return send(404, { error: "no-such-note" });
      const key = req.headers["x-edit-key"];
      if (!key || sha(key) !== p.meta.keyHash) return send(403, { error: "not-yours" });
      if (req.method === "DELETE") {
        await gh("/issues/" + n, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "not_planned" }) });
        changed();
        return send(200, { ok: true });
      }
      const meta = { ...p.meta };
      if (KINDS.includes(body.kind)) meta.kind = body.kind;
      for (const k of ["what", "why", "fix"]) if (k in body) meta[k] = clip(body[k]);
      if (body.target) meta.target = cleanTarget(body.target);
      const issue = await gh("/issues/" + n, { method: "PATCH", body: JSON.stringify({ title: title(meta), body: render(meta) }) });
      changed();
      return send(200, { note: toNote({ issue, meta }) });
    }
    return send(405, { error: "method" });
  } catch (e) {
    return send(e.status === 404 ? 404 : 502, { error: "github" });
  }
}
