// Entry point for Vercel (serverless). api/index.js calls handle() for every request.
// Local and normal-server runs use src/index.ts instead.
import Fastify, { type FastifyInstance } from "fastify";
import { setBackgroundWaiter } from "./background.js";
import { buildApp } from "./app-builder.js";
import { config } from "./config.js";
import { Core } from "./core.js";
import { initMonitoring, reportError } from "./monitoring.js";
import { connectFirestore } from "./store/firestore.js";
import { MemoryStore } from "./store/memory.js";
import type { Store } from "./store/types.js";

async function openStore(): Promise<Store> {
  if (config.store === "firestore") return connectFirestore();
  return new MemoryStore();
}

let booted: Promise<{ app: FastifyInstance; core: Core }> | undefined;
let lastSweep = 0;

/** Starts once per warm copy of the function. A failed start is retried on the next request. */
function boot() {
  booted ??= (async () => {
    await initMonitoring();
    const core = new Core(await openStore());
    await core.init();
    if (config.authProvider === "firebase")
      core.removeAuthUser = async (uid) => {
        const { getAuth } = await import("firebase-admin/auth");
        await getAuth().deleteUser(uid);
      };
    // Vercel sits in front, so the real visitor address comes from the forwarded header.
    const app = Fastify({ logger: false, bodyLimit: 200_000, trustProxy: true });
    buildApp(core, undefined, app);
    await app.ready();
    return { app, core };
  })().catch((e) => {
    booted = undefined;
    throw e;
  });
  return booted;
}

type Req = import("node:http").IncomingMessage;
type Res = import("node:http").ServerResponse;

async function enableWaitUntil() {
  try {
    const { waitUntil } = await import("@vercel/functions");
    setBackgroundWaiter((p) => waitUntil(p));
    return waitUntil;
  } catch {
    return undefined;
  }
}
const waitUntilReady = enableWaitUntil();

export async function handle(req: Req, res: Res): Promise<void> {
  const waitUntil = await waitUntilReady;
  let ctx: { app: FastifyInstance; core: Core };
  try {
    ctx = await boot();
  } catch (e) {
    reportError(e, { where: "boot" });
    console.error("SaaraKaam backend failed to start:", e);
    const message = e instanceof Error ? e.message.slice(0, 300) : "Unknown start-up error";
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.setHeader("access-control-allow-origin", "*");
    res.end(JSON.stringify({ error: "Backend failed to start", detail: message }));
    return;
  }
  // There is no timer on Vercel, so close due bookings now and then, after the reply is sent.
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    lastSweep = now;
    const job = ctx.core.sweep().catch((e) => reportError(e, { where: "sweep" }));
    if (waitUntil) waitUntil(job);
  }
  ctx.app.server.emit("request", req, res);
}
