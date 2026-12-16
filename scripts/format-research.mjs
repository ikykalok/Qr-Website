import fs from "node:fs";
import path from "node:path";

const dir = "docs/research/visualcodes";
for (const name of ["home-CbYqiHdj.js", "studio-Cx777n-E.js"]) {
  const src = fs.readFileSync(path.join(dir, name), "utf8");
  // Simple readable line-breaking for minified JS
  const pretty = src
    .replace(/([;{}])/g, "$1\n")
    .replace(/\n{2,}/g, "\n");
  fs.writeFileSync(path.join(dir, name.replace(".js", ".pretty.txt")), pretty, "utf8");
  console.log("Formatted", name, "->", pretty.split("\n").length, "lines");
}
