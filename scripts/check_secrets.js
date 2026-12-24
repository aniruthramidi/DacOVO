#!/usr/bin/env node
/* Fail if a likely secret is committed. Run: npm run check:secrets
 * Scans tracked text files for key-shaped values. Placeholders and
 * test fixtures with obvious fake values are allowlisted. */
const { execSync } = require("child_process");
const fs = require("fs");
const files = execSync("git ls-files", { encoding: "utf8" })
  .split("\n").filter(Boolean)
  .filter((f) => !/\.(png|jpg|jpeg|gif|ico|lock)$/.test(f));
const patterns = [
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b((trc|lsk|sk|rk)_live_[A-Za-z0-9]{12,}|AKIA[0-9A-Z]{16})/,
  /postgres(ql)?:\/\/[^:\s/]+:[^@\s/]{8,}@/,
  /(GOOGLE_CLIENT_SECRET|SHIP24_API_KEY|TRACE_API_KEY|LASTSCANNED_API_KEY|TOKEN_ENCRYPTION_KEY|DATABASE_URL)\s*=\s*[^\s#]{8,}/,
  /GOCSPX-[A-Za-z0-9_-]{10,}/,
];
let bad = 0;
for (const file of files) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { continue; }
  text.split("\n").forEach((line, i) => {
    if (/REPLACE|example|test|fake|placeholder|<[a-z-]+>/i.test(line)) return;
    if (line.trim().startsWith("#")) return;
    for (const re of patterns) {
      if (re.test(line)) {
        console.error(`${file}:${i + 1}: possible secret (redacted)`);
        bad += 1;
      }
    }
  });
}
if (bad) { console.error(`check_secrets: ${bad} hit(s)`); process.exit(1); }
console.log("check_secrets: clean");
