import fs from "node:fs";
import path from "node:path";

const BASE = "https://visualcodes.aleksandra.design";
const OUT_DIR = path.resolve("public/sites/visualcodes/gallery");
const RESEARCH_DIR = path.resolve("docs/research/visualcodes");

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(RESEARCH_DIR, { recursive: true });

// 1. Download credits-Dlr7azW4.js to inspect exact 48 artwork records
const homeHtml = fs.readFileSync(path.join(RESEARCH_DIR, "home.html"), "utf8");
const studioHtml = fs.readFileSync(path.join(RESEARCH_DIR, "studio.html"), "utf8");

// Find all /gallery/qr-*.webp filenames
const matches = [...homeHtml.matchAll(/\/gallery\/(qr-[a-z0-9-]+\.webp)/g)].map((m) => m[1]);
const uniqueImages = [...new Set(matches)].sort();
console.log(`Found ${uniqueImages.length} unique gallery images in home.html`);

// Also download credits JS chunk if present
const creditsJsMatch = homeHtml.match(/\/assets\/credits-[^"]+\.js/);
if (creditsJsMatch) {
  const url = BASE + creditsJsMatch[0];
  const res = await fetch(url);
  const text = await res.text();
  fs.writeFileSync(path.join(RESEARCH_DIR, "credits-bundle.js"), text, "utf8");
  console.log("Saved credits-bundle.js");
}

// Download all 48 gallery images (800w)
let downloaded = 0;
for (const file of uniqueImages) {
  const dest = path.join(OUT_DIR, file);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    downloaded++;
    continue;
  }
  const url = `${BASE}/gallery/${file}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`Failed ${url}: ${res.status}`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  downloaded++;
}
console.log(`Downloaded ${downloaded}/${uniqueImages.length} gallery images to ${OUT_DIR}`);
