import { buildApp } from "./app-builder.js";
import { config } from "./config.js";
import { Core } from "./core.js";
import { initMonitoring } from "./monitoring.js";
import { MemoryStore } from "./store/memory.js";
import { connectFirestore } from "./store/firestore.js";
import type { Store } from "./store/types.js";

// Vercel detects src/app.ts as the application entrypoint.
// Export the Fastify instance; do not call listen() in a serverless function.
async function openStore(): Promise<Store> {
  if (config.store === "firestore") return connectFirestore();
  console.log("Using the in-memory store. Data is lost on restart. Set STORE=firestore for Firebase.");
  return new MemoryStore();
}

await initMonitoring();
const core = new Core(await openStore());
await core.init();

if (config.authProvider === "firebase") {
  core.removeAuthUser = async (uid) => {
    const { getAuth } = await import("firebase-admin/auth");
    await getAuth().deleteUser(uid);
  };
}

const app = buildApp(core);
export default app;
