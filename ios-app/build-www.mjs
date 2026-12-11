// Copies the live web app (../FirebirdHub) into www/ for the iOS build.
// Leaves out server code (api/), the review overlay (marker) and the staff page.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "FirebirdHub");
const out = join(here, "www");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const SKIP = new Set(["api", "marker", "teacher.html", "HANDOFF.md", "README.md", "package.json", "package-lock.json", "vercel.json", "node_modules", ".vercel"]);
for (const name of ["index.html", "app.js", "styles.css", "qr.js", "vision.js", "felipe-core.js", "club-match.js", "manifest.webmanifest", "assets"]) {
  if (SKIP.has(name)) continue;
  cpSync(join(src, name), join(out, name), { recursive: true });
}
cpSync(join(here, "native", "native.js"), join(out, "native.js"));
// native.js must run before app.js so app.js sees window.FH_NATIVE.
let html = readFileSync(join(out, "index.html"), "utf8");
if (!html.includes('src="native.js')) {
  html = html.replace(/<script src="qr\.js/, '<script src="native.js"></script>\n<script src="qr.js');
}
writeFileSync(join(out, "index.html"), html);
console.log("www built from", src);
