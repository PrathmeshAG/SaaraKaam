import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, OFFLINE_MESSAGE, WEAK_NETWORK_MESSAGE, api, isNetworkError, setToken } from "@/lib/api";
import { sendToServer } from "@/lib/server-sync";

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setToken("");
});

describe("api on a weak connection", () => {
  it("tries a read again by itself, and succeeds when the network comes back", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("net")).mockRejectedValueOnce(new TypeError("net")).mockResolvedValue(ok({ hello: "world" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(api<{ hello: string }>("/x")).resolves.toEqual({ hello: "world" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not repeat a write unless asked, and says the network failed", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("net"));
    vi.stubGlobal("fetch", fetchMock);
    const err = await api("/x", { body: { a: 1 } }).catch((e) => e);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(err).toBeInstanceOf(ApiError);
    expect(isNetworkError(err)).toBe(true);
  });

  it("gives up with a weak-network message when the server does not answer in time", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))),
    );
    const pending = api("/x", { body: { a: 1 }, timeoutMs: 5000 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(5001);
    const err = (await pending) as ApiError;
    expect(err.message).toBe(WEAK_NETWORK_MESSAGE);
    expect(isNetworkError(err)).toBe(true);
  });

  it("says plainly when the phone is offline, without calling the server", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: false });
    await expect(api("/x")).rejects.toMatchObject({ message: OFFLINE_MESSAGE, status: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not treat a server answer as a network problem or retry it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "No." }), { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    const err = (await api("/x").catch((e) => e)) as ApiError;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(err.message).toBe("No.");
    expect(isNetworkError(err)).toBe(false);
  });
});

describe("worker cancellation server sync", () => {
  it("posts the optional reason to the worker cancellation endpoint", async () => {
    setToken("worker-token");
    const fetchMock = vi.fn().mockResolvedValue(ok({ booking: { id: "bk-1" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendToServer(
      { type: "workerCancelBooking", id: "bk-1", reason: "vehicle", at: "2026-12-20T10:00:00.000Z" },
      undefined,
      {} as never,
    )).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/bookings/bk-1/cancel-worker");
    expect(JSON.parse(String(init.body))).toEqual({ reason: "vehicle" });
    expect((init.headers as Record<string, string>)["authorization"]).toBe("Bearer worker-token");
  });
});
