import { buildApp } from "./app-builder.js";
import { config, razorpayTestKeysInProduction } from "./config.js";
import { Core } from "./core.js";
import { flushMonitoring, initMonitoring, reportError } from "./monitoring.js";
import { MemoryStore } from "./store/memory.js";
import { connectFirestore } from "./store/firestore.js";
import type { Store } from "./store/types.js";

async function openStore(): Promise<Store> {
  if (config.store === "firestore") {
    return connectFirestore();
  }
  console.log("Using the in-memory store. Data is lost on restart. Set STORE=firestore for Firebase.");
  return new MemoryStore();
}

if (razorpayTestKeysInProduction) console.warn("Payments are disabled: production is configured with Razorpay test credentials. Configure live credentials to accept payments.");
await initMonitoring();
process.on("unhandledRejection", (e) => reportError(e, { where: "unhandledRejection" }));
process.on("uncaughtException", (e) => {
  reportError(e, { where: "uncaughtException" });
  void flushMonitoring().finally(() => process.exit(1));
});
const core = new Core(await openStore());
await core.init();
if (config.authProvider === "firebase")
  core.removeAuthUser = async (uid) => {
    const { getAuth } = await import("firebase-admin/auth");
    await getAuth().deleteUser(uid);
  };
const app = buildApp(core);
const timer = setInterval(() => void core.sweep().catch((e) => reportError(e, { where: "sweep" })), 60_000);
timer.unref();
await app.listen({ port: config.port, host: process.env["HOST"] ?? "0.0.0.0" });
console.log(`SaaraKaam backend on port ${config.port} (${config.store} store)`);
for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.on(sig, () => {
    void app.close().then(flushMonitoring).finally(() => process.exit(0));
  });
