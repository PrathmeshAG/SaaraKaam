import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app-builder.js";
import { devVerifier } from "../src/auth.js";
import { Core } from "../src/core.js";
import { MemoryStore } from "../src/store/memory.js";

async function ipSeenBy(hops: number, xff?: string) {
  const core = new Core(new MemoryStore());
  await core.init();
  const app = buildApp(core, devVerifier, Fastify({ trustProxy: hops > 0 ? (_a: string, hop: number) => hop < hops : false }));
  const res = await app.inject({
    method: "GET",
    url: "/client-ip",
    remoteAddress: "10.0.0.1",
    headers: xff ? { "x-forwarded-for": xff } : {},
  });
  return (res.json() as { ip: string }).ip;
}

describe("visitor address behind a proxy", () => {
  it("without trust, everyone looks like the proxy (shared rate limit)", async () => {
    expect(await ipSeenBy(0, "9.9.9.9")).toBe("10.0.0.1");
  });
  it("trusting one hop uses the address the proxy added", async () => {
    expect(await ipSeenBy(1, "9.9.9.9")).toBe("9.9.9.9");
  });
  it("trusting one hop ignores an address the visitor made up", async () => {
    expect(await ipSeenBy(1, "1.2.3.4, 9.9.9.9")).toBe("9.9.9.9");
  });
  it("trusting two hops skips the CDN address", async () => {
    expect(await ipSeenBy(2, "9.9.9.9, 172.70.1.1")).toBe("9.9.9.9");
  });
});
