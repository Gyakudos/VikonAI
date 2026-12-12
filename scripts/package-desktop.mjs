import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Runs electron-builder with VIKON_VERSION taken from package.json's
 * `releaseVersion` field (Major.Minor.Sub.Year, e.g. 000.001.000.2026).
 *
 * The npm `version` field has to stay strict semver for electron-builder and
 * npm tooling, so the display/release version lives in `releaseVersion` and is
 * injected through the `${env.VIKON_VERSION}` macro used by artifact names.
 * Usage: node scripts/package-desktop.mjs portable [nsis]
 */

const root = process.cwd();
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

const releaseVersion = String(pkg.releaseVersion ?? "").trim();
if (!/^\d{3}\.\d{3}\.\d{3}\.\d{4}$/.test(releaseVersion)) {
  console.error(
    `package.json "releaseVersion" must look like 000.001.000.2026 (got "${releaseVersion}").`,
  );
  process.exit(1);
}

const targets = process.argv.slice(2).filter(Boolean);
if (targets.length === 0) {
  console.error("Usage: node scripts/package-desktop.mjs <target> [target…]");
  process.exit(1);
}

const cli = path.join(root, "node_modules", "electron-builder", "cli.js");
const child = spawn(process.execPath, [cli, "--win", ...targets], {
  cwd: root,
  env: { ...process.env, VIKON_VERSION: releaseVersion },
  stdio: "inherit",
  windowsHide: false,
});

child.on("error", (error) => {
  console.error("Could not run electron-builder:", error);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    console.error(`electron-builder stopped (${signal}).`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
