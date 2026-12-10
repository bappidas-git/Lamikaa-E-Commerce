#!/usr/bin/env node
// =============================================================================
// LAMIKAA API acceptance suite — runner
// =============================================================================
// Reads ./.env, checks it, and runs the frontend's live-API test
// (../reference_code/src/services/api.live.test.js) against the API it names.
//
//   npm install
//   cp .env.example .env      (Windows: copy .env.example .env)   then edit it
//   npm run test:live
//
// Extra arguments go to Jest, e.g. stop at the first failure:
//   npm run test:live -- --bail
//   npm run test:live -- -t "coupons"
// =============================================================================

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const PRODUCTION_HOSTS = ["core.lamikanaturals.com"];

const fail = (message) => {
  console.error(`\n  ✖ ${message}\n`);
  process.exit(1);
};

// --- 1. read .env (KEY=VALUE per line; # starts a comment) -------------------
const envFile = path.join(__dirname, ".env");
const fromFile = {};
if (fs.existsSync(envFile)) {
  fs.readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const at = trimmed.indexOf("=");
      if (at < 1) return;
      const key = trimmed.slice(0, at).trim();
      let value = trimmed.slice(at + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      fromFile[key] = value;
    });
}
// A variable already set in the shell wins over the file.
const setting = (key) => process.env[key] ?? fromFile[key] ?? "";

const apiUrl = setting("API_URL").replace(/\/+$/, "");
const adminEmail = setting("LIVE_ADMIN_EMAIL");
const adminPassword = setting("LIVE_ADMIN_PASSWORD");

// --- 2. refuse anything that is not a staging API ----------------------------
if (!apiUrl) {
  fail(
    fs.existsSync(envFile)
      ? "API_URL is empty in .env. Set it to your STAGING API, e.g. https://staging-core.example.com/api/v1"
      : "No .env file. Copy .env.example to .env and fill in the staging API URL and admin login."
  );
}
let host;
try {
  host = new URL(apiUrl).hostname.toLowerCase();
} catch {
  fail(`API_URL is not a valid URL: ${apiUrl}`);
}
if (!/^https:\/\/.+\/api\/v1$/.test(apiUrl)) {
  fail(`API_URL must be https and end in /api/v1 (got ${apiUrl}). The first test asserts exactly that.`);
}
if (PRODUCTION_HOSTS.includes(host)) {
  fail(
    `${host} is the PRODUCTION API. This suite registers a customer, places and cancels orders and ` +
      "creates and deletes catalogue rows. Run it against a staging copy only."
  );
}
if (!adminEmail || !adminPassword) {
  fail("LIVE_ADMIN_EMAIL and LIVE_ADMIN_PASSWORD must be set in .env (a STAGING admin account).");
}

// --- 3. run Jest with the environment the frontend's `npm run test:live` uses -
let jestBin;
try {
  jestBin = require.resolve("jest/bin/jest");
} catch {
  fail("Dependencies are not installed. Run `npm install` in this folder first.");
}

console.log(`\n  LAMIKAA API acceptance suite`);
console.log(`  API under test : ${apiUrl}`);
console.log(`  Admin account  : ${adminEmail}`);
console.log(`  This run WRITES test data to that API's database.\n`);

const result = spawnSync(
  process.execPath,
  [jestBin, "--config", path.join(__dirname, "jest.config.js"), "--runInBand", ...process.argv.slice(2)],
  {
    stdio: "inherit",
    cwd: __dirname,
    env: {
      ...process.env,
      LIVE_API: "1",
      CI: "true",
      // Lets Node itself honour HTTPS_PROXY when the machine is behind one.
      NODE_USE_ENV_PROXY: process.env.NODE_USE_ENV_PROXY || "1",
      REACT_APP_API_URL: apiUrl,
      REACT_APP_USE_MOCK_API: "false",
      LIVE_ADMIN_EMAIL: adminEmail,
      LIVE_ADMIN_PASSWORD: adminPassword,
    },
  }
);

if (result.error) fail(`Could not start Jest: ${result.error.message}`);
process.exit(result.status === null ? 1 : result.status);
