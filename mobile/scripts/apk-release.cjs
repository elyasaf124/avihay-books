/**
 * Production release APK build (no device install).
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const mobileRoot = path.join(__dirname, "..");
const androidDir = path.join(mobileRoot, "android");
const gradlewPath = path.join(androidDir, process.platform === "win32" ? "gradlew.bat" : "gradlew");
const envFile = path.join(mobileRoot, ".env.production");

const env = {
  ...process.env,
  NODE_ENV: "production",
  EXPO_ENV_MODE: "production",
  EXPO_NO_METRO_WORKSPACE_ROOT: "1",
};

/** @param {string} filePath */
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    console.error(`Missing ${filePath}`);
    process.exit(1);
  }
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
}

loadEnvFile(envFile);

const check = spawnSync("node", ["scripts/check-google-services.cjs", "--strict"], {
  cwd: mobileRoot,
  stdio: "inherit",
});
if (check.status !== 0) {
  process.exit(check.status ?? 1);
}

const prepare = spawnSync("node", ["scripts/prepare-apk-release.cjs"], {
  cwd: mobileRoot,
  stdio: "inherit",
});
if (prepare.status !== 0) {
  process.exit(prepare.status ?? 1);
}

const gradleArgs = ["assembleRelease", "-x", "lint", "-x", "test"];
const result = spawnSync(gradlewPath, gradleArgs, {
  cwd: androidDir,
  env,
  stdio: "inherit",
  shell: true,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const apkCandidates = [
  path.join(mobileRoot, "android", "app", "build-alt", "outputs", "apk", "release", "app-release.apk"),
  path.join(mobileRoot, "android", "app", "build", "outputs", "apk", "release", "app-release.apk"),
];
const distApk = apkCandidates.find((p) => fs.existsSync(p));
if (distApk) {
  console.log(`\nAPK ready: ${distApk}\n`);
} else {
  console.error("\nBuild finished but app-release.apk was not found under build-alt or build/outputs.\n");
  process.exit(1);
}

process.exit(0);