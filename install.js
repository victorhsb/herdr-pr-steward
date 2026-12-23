import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addSidebar } from "./sidebar.js";

const home = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
const source = fileURLToPath(new URL("./my-open-prs/", import.meta.url));
const target = join(home, "mods", "my-open-prs");
const layoutPath = join(home, "layouts", "herdr-prs.json");
const app = (...args) => execFileSync("herdr-app", args, { stdio: "inherit" });

app("check", source);
if (!existsSync(layoutPath)) {
  app("do", "layout.clone", "--name", "main", "--as", "herdr-prs");
}
const layout = JSON.parse(readFileSync(layoutPath, "utf8"));
const changed = addSidebar(layout);

mkdirSync(target, { recursive: true });
for (const file of ["model.js", "cache.js", "github.js", "pull.svg", "refresh.svg", "main.js", "mod.json"]) {
  copyFileSync(join(source, file), join(target, file));
}
app("check", target);

if (changed) {
  const temp = layoutPath + ".tmp-" + process.pid;
  writeFileSync(temp, JSON.stringify(layout, null, 2) + "\n", { flag: "wx" });
  renameSync(temp, layoutPath);
}
console.log("Installed PR Steward in " + target);
console.log("Use the herdr-prs layout for the sidebar.");
