import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const android = path.join(root, "android");
const keystore = path.join(android, "vikon-release.keystore");
const properties = path.join(android, "keystore.properties");
const alias = "vikon";
const force = process.argv.includes("--force");

if (existsSync(properties) && !force) {
  console.log("android/keystore.properties already exists — keeping it.");
  console.log("Run `npm run android:keystore -- --force` to replace it.");
  process.exit(0);
}

if (force && existsSync(keystore)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `${keystore}.${stamp}.bak`;
  writeFileSync(backup, readFileSync(keystore));
  console.log(`Backed up the old keystore to ${path.basename(backup)}.`);
}

function keytoolPath() {
  const home = process.env.JAVA_HOME;
  if (home) {
    const candidate = path.join(
      home,
      "bin",
      process.platform === "win32" ? "keytool.exe" : "keytool",
    );
    if (existsSync(candidate)) return candidate;
  }
  return "keytool";
}

const password = randomBytes(18).toString("base64url");
const args = [
  "-genkeypair",
  "-v",
  "-keystore",
  keystore,
  "-alias",
  alias,
  "-keyalg",
  "RSA",
  "-keysize",
  "2048",
  "-validity",
  "10000",
  "-storepass",
  password,
  "-keypass",
  password,
  "-dname",
  "CN=Vikon Studio, OU=Companion, O=Vikon, L=Local, ST=Local, C=US",
];

const result = spawnSync(keytoolPath(), args, { stdio: "inherit" });

if (result.error || result.status !== 0) {
  console.error(
    result.error?.message ??
      "keytool failed. Set JAVA_HOME to a JDK 21 install and try again.",
  );
  process.exit(1);
}

writeFileSync(
  properties,
  [
    "storeFile=vikon-release.keystore",
    `storePassword=${password}`,
    `keyAlias=${alias}`,
    `keyPassword=${password}`,
    "",
  ].join("\n"),
  { encoding: "utf8", mode: 0o600 },
);

console.log("Created android/vikon-release.keystore and android/keystore.properties.");
console.log(
  "Both files are gitignored. Back them up — losing them means you can't update an installed release build.",
);
