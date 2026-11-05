// Quick check of a deployed backend.
//   npm run live-check -- https://your-backend.onrender.com https://your-frontend.workers.dev
// The second address (the website) is used to test that the browser is allowed to talk to the backend (CORS).
// Optional: set MY_IP=1.2.3.4 if this computer cannot reach api.ipify.org.
const [api, site] = process.argv.slice(2).map((s) => s?.replace(/\/$/, ""));
if (!api) {
  console.error("Usage: npm run live-check -- <backend-url> [frontend-url]");
  process.exit(1);
}
let failed = 0;
const step = async (name, fn) => {
  try {
    const out = await fn();
    console.log(`PASS  ${name}${out ? "  (" + out + ")" : ""}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL  ${name}  ->  ${e.message}`);
  }
};
const get = async (path, init) => {
  const r = await fetch(api + path, init);
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { r, json, text };
};
// A sleeping free server (Render) can take up to a minute for the first reply.
await step("GET /health (wakes a sleeping server, may take ~1 min)", async () => {
  const t = Date.now();
  const { r, json, text } = await get("/health", { signal: AbortSignal.timeout(120_000) });
  if (r.status !== 200 || !json.ok) throw new Error(`${r.status} ${text.slice(0, 200)}`);
  return `${Math.round((Date.now() - t) / 100) / 10}s`;
});
await step("GET /ready (database reachable)", async () => {
  const { r, json, text } = await get("/ready");
  if (r.status !== 200 || !json.ok) throw new Error(`${r.status} ${text.slice(0, 200)}`);
});
await step("GET /workers (sample workers loaded)", async () => {
  const { r, json } = await get("/workers");
  if (r.status !== 200 || !Array.isArray(json.workers)) throw new Error(`status ${r.status}`);
  return `${json.workers.length} workers`;
});
await step("GET /config (push key shown when alerts are on)", async () => {
  const { r, json } = await get("/config");
  if (r.status !== 200) throw new Error(`status ${r.status}`);
  return json.push?.publicKey ? "browser push ON" : "browser push OFF (VAPID keys not set)";
});
await step("Staff passcode login is refused in production", async () => {
  const { r } = await get("/auth/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ passcode: "admin" }) });
  if (r.status === 200) throw new Error("passcode login worked: this server is NOT in production mode");
  return `status ${r.status}`;
});
await step("Not signed in -> /me is refused", async () => {
  const { r } = await get("/me");
  if (r.status !== 401) throw new Error(`expected 401, got ${r.status}`);
});
// Rate limits work per visitor address, so the server must see the REAL address (TRUST_PROXY).
let myIp = process.env.MY_IP ?? "";
if (!myIp) {
  try { myIp = (await (await fetch("https://api.ipify.org", { signal: AbortSignal.timeout(8000) })).text()).trim(); } catch { /* offline */ }
}
if (myIp) {
  await step("Server sees your real address (TRUST_PROXY is right)", async () => {
    const { json } = await get("/client-ip");
    if (json.ip !== myIp)
      throw new Error(`server saw ${json.ip}, your address is ${myIp}. Change TRUST_PROXY (try 1, then 2) and redeploy. If it shows an internal 10.x address, TRUST_PROXY is 0.`);
  });
  await step("A made-up X-Forwarded-For cannot fake the address", async () => {
    const { json } = await get("/client-ip", { headers: { "x-forwarded-for": "1.2.3.4" } });
    if (json.ip === "1.2.3.4") throw new Error("the server believed a made-up address. Lower TRUST_PROXY by one and redeploy.");
  });
} else {
  console.log("SKIP  address checks (could not find your public address; set MY_IP=... and run again)");
}
if (site) {
  await step(`CORS: ${site} may call the backend`, async () => {
    const { r } = await get("/me", { method: "OPTIONS", headers: { origin: site, "access-control-request-method": "GET", "access-control-request-headers": "authorization" } });
    const allowed = r.headers.get("access-control-allow-origin");
    if (allowed !== site) throw new Error(`got "${allowed ?? "nothing"}". Set CORS_ORIGINS=${site} on the backend (no trailing slash) and redeploy.`);
  });
  await step("CORS: a stranger's website is blocked", async () => {
    const { r } = await get("/me", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "GET" } });
    if (r.headers.get("access-control-allow-origin")) throw new Error("any website is allowed");
  });
}
console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
