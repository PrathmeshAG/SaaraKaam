import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { validateWorkerProfileSearch } from "@/routes/workers.$workerId_";
import { CITIES } from "@/lib/geo";
import { getSeoLandingPage } from "@/data/seoLocations";
import { nearestCity } from "@/lib/ranking";
import { readBrowseCity, readSavedBrowseLocation, writeBrowseLocation } from "@/lib/browse-location";
import { matchContext } from "@/lib/match-context";
import { HeaderLocationPicker } from "@/components/header-location-picker";
import { DemoStateProvider, useDemoState } from "@/lib/demo-state";

const STORAGE_KEY = "sab-kaam-prototype-v3";

function LocationProbe() {
  const { state, dispatch } = useDemoState();
  return (
    <div>
      <output data-testid="city">{state.profile.city}</output>
      <button
        type="button"
        onClick={() => dispatch({
          type: "updateProfile",
          patch: { city: "Wardha", locality: "Civil Lines", placeSet: true },
        })}
      >
        Set Wardha
      </button>
    </div>
  );
}

describe("single location flow", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = "saarakaam:browse-city=; Max-Age=0; Path=/";
    vi.unstubAllGlobals();
  });

  it("persists a guest's header location in localStorage for the next visit", async () => {
    const { getByRole } = render(
      <DemoStateProvider>
        <LocationProbe />
      </DemoStateProvider>,
    );
    fireEvent.click(getByRole("button", { name: "Set Wardha" }));
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as {
        profile?: { city?: string; locality?: string };
      };
      expect(saved.profile?.city).toBe("Wardha");
      expect(saved.profile?.locality).toBe("Civil Lines");
    });
  });

  it("keeps the existing updateProfile server PATCH and sends no new location fields", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { sendToServer } = await import("@/lib/server-sync");
    const { initialState } = await import("@/lib/store");
    await sendToServer(
      {
        type: "updateProfile",
        patch: {
          city: "Wardha",
          locality: "Civil Lines",
          lat: 20.7453,
          lng: 78.6022,
          placeSet: true,
        },
      },
      undefined,
      { state: initialState(), admin: false },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0];
    expect(String(request?.[0]).endsWith("/me")).toBe(true);
    expect(request?.[1]?.method).toBe("PATCH");
    expect(request?.[1]?.body).toBe(JSON.stringify({ city: "Wardha", locality: "Civil Lines" }));
  });

  it("automatically saves the nearest service city when browser permission is already granted", async () => {
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      geolocation: { getCurrentPosition: vi.fn((success: PositionCallback) => success({ coords: { latitude: 20.7453, longitude: 78.6022 } } as unknown as GeolocationPosition)) },
    });
    render(<HeaderLocationPicker />);
    await waitFor(() => expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", source: "gps" }));
    expect(screen.queryByRole("dialog", { name: "Apni location allow karein" })).toBeNull();
  });

  it("shows the permission popup first and requests GPS from the Allow click", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => success({
      coords: { latitude: 20.7453, longitude: 78.6022 },
    } as unknown as GeolocationPosition));
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "prompt" }) },
      geolocation: { getCurrentPosition },
    });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Apni location allow karein" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow location" }));
    await waitFor(() => expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", source: "gps" }));
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("opens the restored Change location dialog after the user denies permission", async () => {
    const getCurrentPosition = vi.fn((_success: PositionCallback, error: PositionErrorCallback) => error({
      code: 1, message: "User denied Geolocation",
    } as GeolocationPositionError));
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "denied" }) },
      geolocation: { getCurrentPosition },
    });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Apni location allow karein" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow location" }));
    expect((await screen.findAllByText("Change location")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Detect my location").length).toBeGreaterThan(0);
    expect(screen.getAllByText("OR").length).toBeGreaterThan(0);
    expect(screen.getAllByPlaceholderText("Search area, city or PIN code").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Address bar ke pin icon se Allow karo/).length).toBeGreaterThan(0);
  });

  it("opens the restored Change location dialog when the user chooses search instead", async () => {
    vi.stubGlobal("navigator", { permissions: { query: vi.fn().mockResolvedValue({ state: "prompt" }) } });
    render(<HeaderLocationPicker />);
    fireEvent.click(await screen.findByRole("button", { name: "Baad me / search se chuno" }));
    expect(screen.getAllByText("Change location").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Detect my location").length).toBeGreaterThan(0);
    expect(screen.getAllByText("OR").length).toBeGreaterThan(0);
  });

  it("does not let automatic GPS overwrite a manually selected area", async () => {
    writeBrowseLocation({ city: "Wardha", area: "Pipri", state: "Maharashtra", lat: 20.73, lng: 78.61, source: "manual" });
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", { permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) }, geolocation: { getCurrentPosition } });
    render(<HeaderLocationPicker />);
    await waitFor(() => expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", area: "Pipri", source: "manual" }));
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("ignores legacy saved locations without an explicit manual or GPS source", () => {
    sessionStorage.setItem("saarakaam:browse-location", JSON.stringify({
      city: "Wardha", area: "Pipri", state: "Maharashtra", lat: 20.73, lng: 78.61,
    }));
    document.cookie = "saarakaam:browse-city=Wardha; Path=/";
    expect(readSavedBrowseLocation()).toBeNull();
  });

  it("refreshes an old automatic GPS location when permission is granted", async () => {
    writeBrowseLocation({ city: "Wardha", area: "", state: "Maharashtra", lat: 20.7453, lng: 78.6022, source: "gps" });
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      geolocation: { getCurrentPosition: vi.fn((success: PositionCallback) => success({
        coords: { latitude: 21.1458, longitude: 79.0882 },
      } as unknown as GeolocationPosition)) },
    });
    render(<HeaderLocationPicker />);
    await waitFor(() => expect(readSavedBrowseLocation()).toMatchObject({ city: "Nagpur", source: "gps" }));
  });

  it("does not silently fall back to an account city when no browse location is saved", () => {
    expect(readBrowseCity()).toBe("");
    expect(readSavedBrowseLocation()).toBeNull();
  });

  it("never treats the signed-in account city, locality or pin as customer browse location", () => {
    expect(matchContext(null)).toEqual({ city: "", area: "", lat: undefined, lng: undefined });
  });

  it("uses only the selected browse location for customer matching", () => {
    const browse = { city: "Wardha", area: "Pipri", state: "Maharashtra", lat: 20.73, lng: 78.61, source: "manual" as const };
    expect(matchContext(browse)).toEqual({ city: "Wardha", area: "Pipri", lat: 20.73, lng: 78.61 });
  });

  it("stores a manually selected locality against its serviceable city", () => {
    expect(writeBrowseLocation({ city: "Wardha", area: "Pipri", state: "Maharashtra", lat: 20.73, lng: 78.61 })).toBe(true);
    expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", area: "Pipri", source: "manual" });
    expect(readBrowseCity()).toBe("Wardha");
  });

  it("uses the nearest known city for a pin and ignores legacy worker-link city queries", () => {
    expect(nearestCity({ lat: 20.9374, lng: 77.7796 }, CITIES, 35)?.name).toBe("Amravati");
    expect(nearestCity({ lat: 20.7453, lng: 78.6022 }, CITIES, 35)?.name).toBe("Wardha");
    expect(validateWorkerProfileSearch({ city: "Nagpur", urgent: "true" })).toEqual({ urgent: true });
    expect(getSeoLandingPage("plumber-in-wardha")?.location.city).toBe("Wardha");
  });

  it.each(["/", "/services", "/explore", "/worker", "/welcome", "/workers"])(
    "keeps the shared shell routes available on %s",
    (path) => {
      const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
      expect(router.matchRoutes(path).at(-1)?.routeId).not.toBe(rootRouteId);
    },
  );
});
