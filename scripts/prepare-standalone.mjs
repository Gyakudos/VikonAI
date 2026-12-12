import { cp, rm, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const nextDir = path.join(root, ".next");
const standaloneDir = path.join(nextDir, "standalone");

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(path.join(standaloneDir, "server.js")))) {
  console.error(
    "Missing .next/standalone/server.js. Run `next build` first (output: \"standalone\").",
  );
  process.exit(1);
}

if (!(await exists(path.join(standaloneDir, "node_modules", "next")))) {
  console.error(
    "The standalone output is missing its bundled node_modules — rebuild with `next build`.",
  );
  process.exit(1);
}

const staticSource = path.join(nextDir, "static");
const staticTarget = path.join(standaloneDir, ".next", "static");
await rm(staticTarget, { recursive: true, force: true });
await cp(staticSource, staticTarget, { recursive: true });

const publicSource = path.join(root, "public");
const publicTarget = path.join(standaloneDir, "public");
if (await exists(publicSource)) {
  await rm(publicTarget, { recursive: true, force: true });
  await cp(publicSource, publicTarget, { recursive: true });
}

console.log("Standalone server prepared in .next/standalone.");
