import { afterEach, describe, expect, it, vi } from "vitest";
import { readBrowseCity, readSavedBrowseLocation, writeBrowseCity, writeBrowseLocation, gpsBrowseCity } from "@/lib/browse-location";
import { addressLabelFields, addressLabelProblem } from "@/lib/booking-location";
import { initialState } from "@/lib/store";
import { sendToServer } from "@/lib/server-sync";
import { cityForArea } from "@/lib/service-cities";
import { areasOf } from "@/lib/geo";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  document.cookie = "saarakaam:browse-city=; Max-Age=0; Path=/; SameSite=Lax";
  vi.unstubAllGlobals();
});

describe("browse city isolation", () => {
  it("stores the full browse location in one sessionStorage record and leaves guest localStorage unchanged", () => {
    const guest = JSON.stringify({ profile: { city: "Wardha", locality: "Civil Lines" } });
    localStorage.setItem("sab-kaam-prototype-v3", guest);
    expect(writeBrowseCity("Pune")).toBe(true);
    expect(JSON.parse(sessionStorage.getItem("saarakaam:browse-location") ?? "{}").city).toBe("Pune");
    expect(readBrowseCity()).toBe("Pune");
    expect(localStorage.getItem("sab-kaam-prototype-v3")).toBe(guest);
  });

  it("accepts unsupported Goa and makes it the active browse city", () => {
    expect(writeBrowseCity("Nagpur")).toBe(true);
    expect(writeBrowseCity("Goa")).toBe(true);
    expect(JSON.parse(sessionStorage.getItem("saarakaam:browse-location") ?? "{}").city).toBe("Goa");
    expect(readBrowseCity()).toBe("Goa");
  });

  it("does not use an account city as browse fallback and rejects unsupported GPS cities", () => {
    expect(readBrowseCity()).toBe("");
    expect(gpsBrowseCity("Goa", false)).toBeNull();
    expect(gpsBrowseCity("Goa", true)).toBeNull();
    expect(gpsBrowseCity("Pune", true)).toBe("Pune");
  });

  it("restores the full manually selected area from the shared cookie record", () => {
    expect(writeBrowseLocation({ city: "Wardha", area: "Pipri", state: "Maharashtra", lat: 20.73, lng: 78.61, source: "manual" })).toBe(true);
    sessionStorage.clear();
    expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", area: "Pipri", source: "manual" });
  });

  it("preserves GPS source metadata when restoring the browse location", () => {
    expect(writeBrowseLocation({ city: "Wardha", area: "", state: "Maharashtra", lat: 20.73, lng: 78.61, source: "gps" })).toBe(true);
    sessionStorage.clear();
    expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", source: "gps" });
  });

  it.each(["Pipri", "Sawangi", "Salod"])("resolves %s to Wardha using the service-city area registry", (area) => {
    expect(cityForArea(area)?.name).toBe("Wardha");
    expect(areasOf("Wardha")).toContain(area);
  });

  it("does not issue a profile request when browse city changes", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(writeBrowseCity("Mumbai")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("booking address labels", () => {
  it("requires a non-empty note only for Other", () => {
    expect(addressLabelProblem("other", "")).toBe("Enter a name for this address.");
    expect(addressLabelProblem("other", "   ")).toBe("Enter a name for this address.");
    expect(addressLabelProblem("home", "")).toBeNull();
    expect(addressLabelProblem("office", "")).toBeNull();
  });

  it("preserves the old payload when no label is selected and emits only valid label keys", () => {
    expect(addressLabelFields(undefined, "")).toEqual({});
    expect(addressLabelFields("home", "ignored")).toEqual({ addressLabel: "home" });
    expect(addressLabelFields("office", "ignored")).toEqual({ addressLabel: "office" });
    expect(addressLabelFields("other", "  My shop  ")).toEqual({
      addressLabel: "other",
      addressLabelNote: "My shop",
    });
  });

  it("posts optional labels without changing existing city, area or address keys", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendToServer(
      {
        type: "createBooking",
        id: "booking-label-test",
        at: "2026-12-05T12:00:00.000Z",
        workerId: "worker-test",
        city: "Nagpur",
        area: "",
        address: "12 Ring Road, Nagpur",
        mapsUrl: "https://www.google.com/maps/search/?api=1&query=21.1458,79.0882",
        lat: 21.1458,
        lng: 79.0882,
        date: "2026-12-06",
        time: "10:00 AM",
        estimate: 500,
        kind: "fixed",
        urgent: false,
        sizeLabel: "Small",
        problem: "Repair",
        note: "",
        phone: "9876543210",
        addressLabel: "other",
        addressLabelNote: "My shop",
      },
      undefined,
      { state: initialState(), admin: false },
    );
    const request = fetchMock.mock.calls[0];
    const body = JSON.parse(String(request?.[1]?.body)) as Record<string, unknown>;
    expect(String(request?.[0])).toContain("/bookings");
    expect(body).toMatchObject({
      city: "Nagpur",
      area: "",
      address: "12 Ring Road, Nagpur",
      addressLabel: "other",
      addressLabelNote: "My shop",
      workerIds: ["worker-test"],
    });
    expect(body).not.toHaveProperty("cityName");
    expect(body).not.toHaveProperty("areaName");
  });

  it("keeps the legacy same-city booking payload free of new label keys", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendToServer(
      {
        type: "createBooking",
        id: "booking-legacy-test",
        at: "2026-12-05T12:00:00.000Z",
        workerId: "worker-test",
        city: "Nagpur",
        area: "Dharampeth",
        address: "12 Ring Road, Nagpur",
        mapsUrl: "https://www.google.com/maps/search/?api=1&query=21.1458,79.0882",
        lat: 21.1458,
        lng: 79.0882,
        date: "2026-12-06",
        time: "10:00 AM",
        estimate: 500,
        kind: "fixed",
        urgent: false,
        sizeLabel: "Small",
        problem: "Repair",
        note: "",
        phone: "9876543210",
      },
      undefined,
      { state: initialState(), admin: false },
    );
    const request = fetchMock.mock.calls[0];
    const body = JSON.parse(String(request?.[1]?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur" });
    expect(body).not.toHaveProperty("addressLabel");
    expect(body).not.toHaveProperty("addressLabelNote");
  });
});
