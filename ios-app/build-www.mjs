// Copies the live web app (../FirebirdHub) into www/ for the iOS build.
// Leaves out server code (api/), the review overlay (marker) and the staff page.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "FirebirdHub");
const out = join(here, "www");
// Stop on a syntax error: a broken native.js or app.js would ship an app that only half works.
for (const f of [join(here, "native", "native.js"), join(src, "app.js"), join(src, "felipe-core.js"), join(src, "club-match.js")]) {
  execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const SKIP = new Set(["api", "marker", "teacher.html", "HANDOFF.md", "README.md", "package.json", "package-lock.json", "vercel.json", "node_modules", ".vercel"]);
for (const name of ["index.html", "app.js", "styles.css", "qr.js", "vision.js", "felipe-core.js", "club-match.js", "manifest.webmanifest", "assets"]) {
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
writeFileSync(join(out, "index.html"), html);
console.log("www built from", src);
