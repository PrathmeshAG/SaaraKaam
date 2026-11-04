import Fastify from "fastify";
import { buildApp } from "./app-builder.js";
import { config } from "./config.js";
import { Core } from "./core.js";
import { initMonitoring } from "./monitoring.js";
import { MemoryStore } from "./store/memory.js";
import { connectFirestore } from "./store/firestore.js";
import type { Store } from "./store/types.js";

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

const app = Fastify({ logger: false, bodyLimit: 200_000, trustProxy: true });
buildApp(core, undefined, app);

// Vercel's Fastify integration detects this entrypoint and adapts the listening server.
await app.listen({ port: Number(process.env["PORT"] ?? 3000), host: "0.0.0.0" });
