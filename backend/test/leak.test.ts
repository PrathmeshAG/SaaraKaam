import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { findContactLeak } from "../src/shared/contact.js";
import { conversationId } from "../src/domain/social.js";
import { setup } from "./helpers.js";

describe("contact leak guard", () => {
  it.each([
    ["call me 9876543210", "phone"],
    ["98765 43210", "phone"],
    ["9.8.7.6.5.4.3.2.1.0", "phone"],
    ["९८७६५४३२१०", "phone"],
    ["nine eight seven six five four three two one zero", "phone"],
    ["mera mail a.b@gmail.com", "email"],
    ["a dot b at gmail dot com", null],
    ["visit www.xyz.com", "link"],
    ["wa.me/919876543210", "phone"],
    ["dm me @rahul_plumber", "handle"],
    ["insta pe aao", "app"],
    ["whatsapp karo", "app"],
  ])("%s -> %s", (text, kind) => {
    expect(findContactLeak(text)).toBe(kind);
  });
  it.each(["Can you come at 10:30 tomorrow?", "Tap is leaking, 2 taps in 3 rooms", "Budget is 1500 rupees", "OK, see you on 12 Dec 2026"])(
    "lets %s through",
    (text) => expect(findContactLeak(text)).toBeNull(),
  );
  it("third blocked attempt files a report for staff", async () => {
    const s = await setup("memory");
    const a = await s.login("leaka");
    const b = await s.login("leakb");
    await s.call("POST", "/conversations", a.token, { withUserId: b.id, topic: "Tap" });
    const cid = conversationId(a.id, b.id, "Tap");
    for (const i of [1, 2, 3])
      expect((await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: `m_leak${i}`, text: "insta pe baat karo" })).status).toBe(400);
    (config as { adminPasscode: string }).adminPasscode = "correct-horse-battery";
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    const reports = (await s.call("GET", "/admin/data", adm)).body as { items?: { reason: string }[] };
    expect(JSON.stringify(reports)).toContain("Tried to take bookings off the platform");
  });
});
