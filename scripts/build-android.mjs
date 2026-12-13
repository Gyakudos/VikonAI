import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const android = path.join(root, "android");
const release = path.join(root, "release");
const packageJson = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8"),
);
const version = packageJson.releaseVersion || packageJson.version || "0.0.0";
const parts = String(version).split(".");
const versionCode =
  Number(parts[3] || 0) * 1000 +
  Number(parts[1] || 0) * 100 +
  Number(parts[2] || 0);

const isWindows = process.platform === "win32";

function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: isWindows,
    cwd: root,
    ...options,
    env: { ...process.env, ...(options.env ?? {}) },
  });

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function androidEnv() {
  const env = {
    VIKON_APP_VERSION: version,
    VIKON_APP_CODE: String(versionCode),
  };

  if (!process.env.JAVA_HOME && existsSync("F:\\dev\\jdk21")) {
    env.JAVA_HOME = "F:\\dev\\jdk21";
  }
  if (!process.env.ANDROID_HOME && existsSync("F:\\dev\\android-sdk")) {
    env.ANDROID_HOME = "F:\\dev\\android-sdk";
  }

  return env;
}

if (!existsSync(path.join(android, "build.gradle"))) {
  console.error("Missing android/. Run `npx cap add android` first.");
  process.exit(1);
}

if (!existsSync(path.join(android, "keystore.properties"))) {
  console.log("No release keystore yet — creating one.");
  run("node", [path.join("scripts", "make-keystore.mjs")]);
}

run("node", [path.join("scripts", "make-mobile-assets.mjs")]);
run("npx", ["cap", "sync", "android"]);

const env = androidEnv();
const gradlew = path.join(android, isWindows ? "gradlew.bat" : "./gradlew");

run(gradlew, ["assembleDebug", "assembleRelease", "--no-daemon"], {
  cwd: android,
  env,
});

const outputs = [
  {
    source: path.join(
      android,
      "app",
      "build",
      "outputs",
      "apk",
      "debug",
      "app-debug.apk",
    ),
    target: path.join(release, `Vikon-Companion-${version}-debug.apk`),
  },
  {
    source: path.join(
      android,
      "app",
      "build",
      "outputs",
      "apk",
      "release",
      "app-release.apk",
    ),
    target: path.join(release, `Vikon-Companion-${version}-release.apk`),
  },
];

await mkdir(release, { recursive: true });

for (const output of outputs) {
  if (!existsSync(output.source)) {
    console.error(`Missing build artifact: ${output.source}`);
    process.exit(1);
  }
  await copyFile(output.source, output.target);
  const info = await stat(output.target);
  console.log(
    `\n${path.relative(root, output.target)}  ${(info.size / 1024 / 1024).toFixed(1)} MB`,
  );
}

console.log("\nAndroid build complete.");
