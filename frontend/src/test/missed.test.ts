import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.fn(async () => ({}));
let token = "";
vi.mock("@/lib/api", () => ({ api, apiEnabled: true, getToken: () => token }));

describe("reportMissed", () => {
  beforeEach(() => api.mockClear());
  it("needs a signed-in customer", async () => {
    const { reportMissed } = await import("@/lib/missed");
    token = "";
    reportMissed({ trade: "plumber", city: "Nagpur", urgent: true });
    expect(api).not.toHaveBeenCalled();
    token = "t";
    reportMissed({ trade: "plumber", city: "Nagpur", urgent: true });
    expect(api).toHaveBeenCalledWith("/bookings/missed", expect.objectContaining({ method: "POST" }));
  });
});
