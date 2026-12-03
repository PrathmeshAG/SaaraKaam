import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { canAccessBusinessFlow, isLegacyBusinessJob } from "../src/business-flow.js";
import { setup } from "./helpers.js";

const previous = {
  enabled: config.businessFlowEnabled,
  ids: [...config.businessFlowAllowedUserIds],
  cutoff: config.businessFlowLegacyCutoff,
};

afterEach(() => {
  config.businessFlowEnabled = previous.enabled;
  config.businessFlowAllowedUserIds = [...previous.ids];
  config.businessFlowLegacyCutoff = previous.cutoff;
});

describe("business flow access policy", () => {
  it("denies access by default when disabled and the allowlist is empty", () => {
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    expect(canAccessBusinessFlow({ id: "u-owner" })).toBe(false);
    expect(canAccessBusinessFlow(null)).toBe(false);
    expect(canAccessBusinessFlow(undefined)).toBe(false);
  });

  it("matches only the verified internal users.id against the server allowlist", () => {
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = ["u-owner"];
    expect(canAccessBusinessFlow({ id: "u-owner" })).toBe(true);
    expect(canAccessBusinessFlow({ id: "firebase-auth-uid" })).toBe(false);
    expect(canAccessBusinessFlow({ id: "owner@example.com" })).toBe(false);
  });

  it("allows everyone only when the backend global flag is explicitly enabled", () => {
    config.businessFlowEnabled = true;
    config.businessFlowAllowedUserIds = [];
    expect(canAccessBusinessFlow({ id: "u-anyone" })).toBe(true);
  });

  it("allows only listings created before the configured deployment cutoff for legacy employer responses", () => {
    config.businessFlowLegacyCutoff = "2026-12-04T00:00:00.000Z";
    expect(isLegacyBusinessJob("2026-12-03T23:59:59.000Z")).toBe(true);
    expect(isLegacyBusinessJob("2026-12-04T00:00:00.000Z")).toBe(false);
    expect(isLegacyBusinessJob("not-a-date")).toBe(false);
    config.businessFlowLegacyCutoff = "";
    expect(isLegacyBusinessJob("2026-12-03T23:59:59.000Z")).toBe(false);
  });

  it("blocks business write and verification routes for a signed-in non-allowlisted user", async () => {
    const server = await setup();
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    const owner = await server.login("featureflag");

    expect((await server.call("PUT", "/me/business", owner.token, {})).status).toBe(403);
    expect((await server.call("GET", "/me/business-verification", owner.token)).status).toBe(403);
    expect((await server.call("POST", "/me/business-verification", owner.token, {})).status).toBe(403);
    expect((await server.call("POST", "/listings/job", owner.token, {})).status).toBe(403);
    expect((await server.call("POST", "/payments/order", owner.token, { kind: "job-listing" })).status).toBe(403);
  });

});
