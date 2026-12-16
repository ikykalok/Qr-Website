import fs from "node:fs";
import path from "node:path";

const base = "https://visualcodes.aleksandra.design";
const dir = "docs/research/visualcodes";
const files = ["home.html", "studio.html", "credits.html"];
const urls = new Set();

for (const f of files) {
  const html = fs.readFileSync(path.join(dir, f), "utf8");
  for (const m of html.matchAll(/\/assets\/[A-Za-z0-9_.-]+\.(?:js|css)/g)) {
    urls.add(m[0]);
  }
}

console.log("Found assets:", [...urls].join(", "));
for (const u of urls) {
  const res = await fetch(base + u);
  const txt = await res.text();
  const name = u.split("/").pop();
  fs.writeFileSync(path.join(dir, name), txt, "utf8");
  console.log("Saved", name, txt.length);
}
