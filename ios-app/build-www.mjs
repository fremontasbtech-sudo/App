// Copies the live web app (../FirebirdHub) into www/ for the iOS build.
// Leaves out server code (api/), the review overlay (marker) and the staff page.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "FirebirdHub");
const out = join(here, "www");
// Stop on a syntax error: a broken native.js or app.js would ship an app that only half works.
for (const f of [join(here, "native", "native.js"), join(src, "app.js"), join(src, "felipe-core.js"), join(src, "club-match.js"), join(src, "grade-math.js")]) {
  execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const SKIP = new Set(["api", "marker", "teacher.html", "HANDOFF.md", "README.md", "package.json", "package-lock.json", "vercel.json", "node_modules", ".vercel"]);
for (const name of ["index.html", "app.js", "styles.css", "qr.js", "felipe-core.js", "club-match.js", "grade-math.js", "manifest.webmanifest", "assets"]) {
  if (SKIP.has(name)) continue;
  cpSync(join(src, name), join(out, name), { recursive: true });
}
cpSync(join(here, "native", "native.js"), join(out, "native.js"));
// FH_DEBUG=1 adds an on-screen error box (native/debug.js) for Simulator testing. Never ship it.
const DEBUG = process.env.FH_DEBUG === "1";
if (DEBUG) cpSync(join(here, "native", "debug.js"), join(out, "debug.js"));
cpSync(join(here, "native", "fonts"), join(out, "fonts"), { recursive: true });
// native.js must run before app.js so app.js sees window.FH_NATIVE.
let html = readFileSync(join(out, "index.html"), "utf8");
if (!html.includes('src="native.js')) {
  html = html.replace(/<script src="qr\.js/, (DEBUG ? '<script src="debug.js"></script>\n' : '') + '<script src="native.js"></script>\n<script src="qr.js');
}
// Fonts come from the app bundle, not Google: works offline and sends nothing to Google.
html = html.replace(/<link rel="preconnect" href="https:\/\/fonts\.g[^>]*>\n?/g, "")
  .replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, '<link rel="stylesheet" href="fonts/fonts.css">\n')
  .replace(/<noscript><link href="https:\/\/fonts\.googleapis\.com[^<]*<\/noscript>\n?/, "");
if (/fonts\.googleapis/.test(html)) throw new Error("Google Fonts link still in index.html");
// vision.js (Spirit Fit Check) imports Transformers.js from a CDN. Spirit Wear is off in v1 and App
// Review does not allow code downloaded at run time (2.5.2), so the app ships without it; the Fit
// Check code in app.js already skips itself when window.SpiritVision is missing.
html = html.replace(/<script src="vision\.js[^"]*"><\/script>\n?/, "");
if (/vision\.js/.test(html)) throw new Error("vision.js still in index.html");
writeFileSync(join(out, "index.html"), html);
// Every font file named in fonts.css must exist next to it (its urls are relative to fonts/).
{ const css = readFileSync(join(out, "fonts", "fonts.css"), "utf8");
  for (const m of css.matchAll(/url\(([^)]+)\)/g)) if (!existsSync(join(out, "fonts", m[1]))) throw new Error("missing font " + m[1]); }
// No script may load code from the internet.
for (const f of readdirSync(out).filter((n) => /\.(js|html)$/.test(n))) {
  const t = readFileSync(join(out, f), "utf8");
  if (/<script[^>]+src="https?:|import\(\s*["'`]https?:|from\s+["'`]https?:/.test(t)) throw new Error("remote code in " + f);
}
console.log("www built from", src);
