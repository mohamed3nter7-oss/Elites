// Local development server. On Vercel, api/index.ts is used instead.
import "dotenv/config";
import { createApp } from "./app.js";
import { env, missingConfig } from "./env.js";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`[mashoora-api] listening on http://localhost:${env.PORT}`);
  const missing = missingConfig();
  if (missing.length > 0) {
    console.warn(`[mashoora-api] missing configuration: ${missing.join(", ")} (see .env.example)`);
  }
});
