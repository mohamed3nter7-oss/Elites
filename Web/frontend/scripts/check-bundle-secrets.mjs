// W4 security check: fails if the built bundle contains anything that must stay server-side.
// Run after `npm run build`: npm run check:secrets
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const FORBIDDEN = [
  /service_role/i,
  /SUPABASE_SERVICE_ROLE_KEY/,
  /X-Mashoora-Secret/i,
  /MASHOORA_WEBHOOK_SECRET/,
  /n8n\.cloud/i,
  /\/webhook\/wf-0/i,
];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

let failed = false;
for (const file of walk(DIST)) {
  if (!/\.(js|html|css|map|json)$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  for (const pattern of FORBIDDEN) {
    if (pattern.test(text)) {
      console.error(`Forbidden value ${pattern} found in ${file}`);
      failed = true;
    }
  }
}
if (failed) process.exit(1);
console.log("Bundle secret check passed: no server-only values in dist/.");
