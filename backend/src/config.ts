// Read backend/.env when it exists (Node 22 can do this without extra packages). Real environment variables win.
try {
  process.loadEnvFile(".env");
} catch {
  /* no .env file: use the environment as it is */
}
const env = process.env;

export type StoreKind = "memory" | "firestore";

export const PRODUCTION_CORS_ORIGINS = ["https://saarakaam.in", "https://www.saarakaam.in"] as const;
export function resolveCorsOrigins(configured: string | undefined): string[] {
  const configuredOrigins = (configured ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  return [...new Set([
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    ...PRODUCTION_CORS_ORIGINS,
    ...configuredOrigins,
  ])];
}

export const config = {
  port: Number(env["PORT"] ?? 8787),
  corsOrigins: resolveCorsOrigins(env["CORS_ORIGINS"]),
  jwtSecret: env["JWT_SECRET"] ?? "dev-only-secret-dev-only-secret-dev-only",
  store: (env["STORE"] ?? "memory") as StoreKind,
  firebaseServiceAccount: env["FIREBASE_SERVICE_ACCOUNT"] ?? "",
  firebaseProjectId: env["FIREBASE_PROJECT_ID"] ?? "",
  /** Shared passcode for trying the admin pages. Switched off in production. */
  adminPasscode: env["ADMIN_PASSCODE"] ?? "",
  /** Google accounts that are always owners of the admin area (comma separated). */
  adminEmails: (env["ADMIN_EMAILS"] ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  sentryDsn: env["SENTRY_DSN"] ?? "",
  authProvider: (env["AUTH_PROVIDER"] ?? "dev") as "dev" | "firebase",
  /** Business registration/job posting is off unless globally enabled or the verified internal user ID is allowlisted. */
  businessFlowEnabled: env["BUSINESS_FLOW_ENABLED"] === "true",
  businessFlowAllowedUserIds: (env["BUSINESS_FLOW_ALLOWED_USER_IDS"] ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  /** "demo": no money moves. "razorpay": real orders, signature checks, webhooks and refunds. Set automatically when the keys are present. */
  razorpay: {
    keyId: env["RAZORPAY_KEY_ID"] ?? "",
    keySecret: env["RAZORPAY_KEY_SECRET"] ?? "",
    webhookSecret: env["RAZORPAY_WEBHOOK_SECRET"] ?? "",
    /** RazorpayX account number (RazorpayX dashboard). With it staff can send a worker's withdrawal in one click. */
    accountNumber: env["RAZORPAYX_ACCOUNT_NUMBER"] ?? "",
  },
  /** Secret that seals government ID numbers and photos before they are stored. Set it once and never change it. */
  idKey: env["ID_ENCRYPTION_KEY"] ?? "",
  /** A new worker must give a government ID when registering. On by default; set REQUIRE_WORKER_ID=0 to switch it off. */
  requireWorkerId: env["REQUIRE_WORKER_ID"] === "1" || (env["REQUIRE_WORKER_ID"] === undefined && env["NODE_ENV"] !== "test"),
  /** Set to 1 only to run a production server with pretend payments (never with real customers). */
  allowDemoPayments: env["ALLOW_DEMO_PAYMENTS"] === "1",
  /** Temporary production test-mode override. Remove before switching to live Razorpay keys. */
  allowTestKeys: env["ALLOW_TEST_KEYS"] === "1",
  /** Alerts. Each channel switches on when its keys are present. */
  push: {
    publicKey: env["VAPID_PUBLIC_KEY"] ?? "",
    privateKey: env["VAPID_PRIVATE_KEY"] ?? "",
    subject: env["VAPID_SUBJECT"] ?? "mailto:help@saarakaam.example",
  },
  sms: { provider: env["SMS_PROVIDER"] ?? "", authKey: env["SMS_AUTH_KEY"] ?? "", sender: env["SMS_SENDER"] ?? "", templates: env["SMS_TEMPLATE_ID"] ?? "" },
  whatsapp: { token: env["WHATSAPP_TOKEN"] ?? "", phoneId: env["WHATSAPP_PHONE_ID"] ?? "", template: env["WHATSAPP_TEMPLATE"] ?? "sabkaam_update" },
  production: env["NODE_ENV"] === "production",
  /** Fill an empty database with invented sample workers. On by default except in production. SEED_SAMPLE=1 forces it on. */
  seedSample: env["SEED_SAMPLE"] ? env["SEED_SAMPLE"] === "1" : env["NODE_ENV"] !== "production",
  /**
   * How many proxy servers sit in front of this one (Render: try 1, then 2; none: 0). Decides which address in
   * X-Forwarded-For is the visitor, which the rate limits depend on. "npm run live-check" tells you if it is right.
   */
  trustProxy: ((): boolean | ((address: string, hop: number) => boolean) => {
    const v = (env["TRUST_PROXY"] ?? "").trim().toLowerCase();
    if (v === "" || v === "0" || v === "false") return false;
    if (v === "true") return true;
    const n = Number(v);
    // Fastify has no plain hop-count setting, so trust the first n hops with a function.
    return Number.isInteger(n) && n > 0 ? (_address: string, hop: number) => hop < n : false;
  })(),
  /** True on Vercel. Many short-lived copies of the server run at once there, so memory caches must be short. */
  serverless: Boolean(env["VERCEL"]) || env["SERVERLESS"] === "1",
  /**
   * Cloudflare R2 holds photos and voice intros (nothing else). Switches on when all five values are present.
   * R2_PUBLIC_BASE is the public address of the bucket, for example https://media.yourdomain.com (a Cloudflare custom domain).
   */
  media: {
    accountId: env["R2_ACCOUNT_ID"] ?? "",
    accessKeyId: env["R2_ACCESS_KEY_ID"] ?? "",
    secretAccessKey: env["R2_SECRET_ACCESS_KEY"] ?? "",
    bucket: env["R2_BUCKET"] ?? "",
    /** Only for tests or a self-hosted store (MinIO). Leave empty to use Cloudflare. */
    endpoint: (env["R2_ENDPOINT"] ?? "").trim().replace(/\/+$/, ""),
    publicBase: (env["R2_PUBLIC_BASE"] ?? "").trim().replace(/\/+$/, ""),
    /** Per file. The app shrinks photos to about 100 KB and voice notes to about 150 KB before sending. */
    imageMaxBytes: Number(env["MEDIA_IMAGE_MAX_KB"] ?? 400) * 1024,
    audioMaxBytes: Number(env["MEDIA_AUDIO_MAX_KB"] ?? 600) * 1024,
  },
  sessionDays: 30,
  limits: {
    /** Per address and minute. Generous, because many people can share one phone network address. */
    readsPerMin: Number(env["LIMIT_READS_PER_MIN"] ?? 900),
    writesPerMin: Number(env["LIMIT_WRITES_PER_MIN"] ?? 180),
    signInsPer10Min: Number(env["LIMIT_SIGNINS_PER_10MIN"] ?? 40),
  },
  /** A listing or worker is hidden for review once this many different people report it. 0 = off. */
  autoHideReports: Number(env["AUTO_HIDE_REPORTS"] ?? 3),
};

export type RazorpayProductionKeyPolicy = "blocked" | "test" | "normal";
export function razorpayProductionKeyPolicy(production: boolean, keyId: string, allowTestKeys: boolean): RazorpayProductionKeyPolicy {
  if (!production || !keyId.startsWith("rzp_test_")) return "normal";
  return allowTestKeys ? "test" : "blocked";
}

export const razorpayTestKeysInProduction = config.production && config.razorpay.keyId.startsWith("rzp_test_");
export const razorpayTestKeysBlockedInProduction =
  razorpayProductionKeyPolicy(config.production, config.razorpay.keyId, config.allowTestKeys) === "blocked";
export const razorpayTestModeInProduction =
  razorpayProductionKeyPolicy(config.production, config.razorpay.keyId, config.allowTestKeys) === "test";

if (config.production) {
  if (config.jwtSecret.length < 32 || config.jwtSecret.startsWith("dev-only"))
    throw new Error("Set a long random JWT_SECRET before running in production.");
  if (config.requireWorkerId && config.idKey.length < 24)
    throw new Error("Set ID_ENCRYPTION_KEY (24 or more random characters) before running in production. It seals ID numbers and photos. Never change it later, or stored IDs cannot be read.");
  if (config.authProvider !== "firebase")
    throw new Error("AUTH_PROVIDER=dev cannot be used in production. Use AUTH_PROVIDER=firebase.");
  if (config.store !== "firestore") throw new Error("Use STORE=firestore in production.");
  const rz = config.razorpay;
  if (!rz.keyId && !config.allowDemoPayments)
    throw new Error("Set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET, or ALLOW_DEMO_PAYMENTS=1 to run with pretend payments.");
  if (rz.keyId && !razorpayTestKeysBlockedInProduction && (!rz.keySecret || !rz.webhookSecret))
    throw new Error("Razorpay needs RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET as well.");
  if (config.adminEmails.length === 0)
    throw new Error("Set ADMIN_EMAILS to the Google email(s) of the first owner(s).");
}
