// Vercel function: every path is rewritten here (see vercel.json). The real code is built into dist/.
// If the server cannot start (usually a missing or wrong environment variable) the person sees the
// reason as JSON instead of a blank Vercel error page. The same message is also in Vercel > Logs.
export default async function handler(req, res) {
  let mod;
  try {
    mod = await import("../dist/serverless.js");
  } catch (e) {
    console.error("SaaraKaam backend failed to load:", e);
    const detail = e instanceof Error ? e.message.slice(0, 300) : "Unknown error";
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.setHeader("access-control-allow-origin", "*");
    res.end(JSON.stringify({ error: "Backend failed to start", detail }));
    return;
  }
  return mod.handle(req, res);
}
