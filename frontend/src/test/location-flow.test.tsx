import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { validateWorkerProfileSearch } from "@/routes/workers.$workerId_";
import { CITIES } from "@/lib/geo";
import { cityForPoint, nearestLiveCity, resolveServiceCityForPlace } from "@/lib/service-cities";
import { getSeoLandingPage, resolveSeoLandingPage, resolveSeoLocationSlug } from "@/data/seoLocations";
import { nearestCity } from "@/lib/ranking";
import { readBrowseCity, readSavedBrowseLocation, writeBrowseLocation } from "@/lib/browse-location";
import { matchContext } from "@/lib/match-context";
import { resetLocationFlowForTests } from "@/lib/location-flow";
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
  beforeEach(() => { window.history.replaceState({}, "", "/"); localStorage.clear(); sessionStorage.clear(); resetLocationFlowForTests(); });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = "saarakaam:browse-city=; Max-Age=0; Path=/";
    vi.unstubAllGlobals();
    vi.useRealTimers();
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
    expect(screen.getByRole("button", { name: "Change locality. Currently Wardha" })).toBeTruthy();
  });

  it("requests the native browser location prompt on page load before showing any app dialog", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => success({
      coords: { latitude: 20.7453, longitude: 78.6022 },
    } as unknown as GeolocationPosition));
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "prompt" }) },
      geolocation: { getCurrentPosition },
    });
    render(<HeaderLocationPicker />);
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog", { name: "Apni location allow karein" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Change location" })).toBeNull();
    await waitFor(() => expect(readSavedBrowseLocation()).toMatchObject({ city: "Wardha", source: "gps" }));
  });

  it("shows the app Allow location fallback only when the native request has no callback after twelve seconds", async () => {
    vi.useFakeTimers();
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "prompt" }) },
      geolocation: { getCurrentPosition },
    });
    render(<HeaderLocationPicker />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Apni location allow karein" })).toBeNull();
    await act(async () => { vi.advanceTimersByTime(12000); });
    expect(screen.getByRole("dialog", { name: "Apni location allow karein" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Change location" })).toBeNull();
    expect(screen.getByRole("button", { name: "Allow location" })).toBeTruthy();
  });

  it("shows the restored Change location dialog directly when permission is denied", async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "denied" }) },
      geolocation: { getCurrentPosition },
    });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Apni location allow karein" })).toBeNull();
    expect(screen.getByRole("button", { name: "Detect my location" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Search area, city or PIN code")).toBeTruthy();
    expect(screen.getByText(/Location band hai/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change locality. Currently Choose location" })).toBeTruthy();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("locks background scrolling, traps dialog focus, and closes on Escape", async () => {
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "denied" }) },
      geolocation: { getCurrentPosition: vi.fn() },
    });
    render(<HeaderLocationPicker />);
    const dialog = await screen.findByRole("dialog", { name: "Change location" });
    expect(document.body.style.overflow).toBe("hidden");
    const first = dialog.querySelector<HTMLButtonElement>(".area-picker-close");
    const last = dialog.querySelector<HTMLInputElement>("#header-area-search");
    expect(first).toBeTruthy();
    expect(last).toBeTruthy();
    last!.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Change location" })).toBeNull();
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("shows the Change location dialog when the browser blocks a granted geolocation request", async () => {
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      geolocation: {
        getCurrentPosition: vi.fn((_success: PositionCallback, failure: PositionErrorCallback) => failure({
          code: 1,
          message: "Permission denied",
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        } as GeolocationPositionError)),
      },
    });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Detect my location" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Search area, city or PIN code")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change locality. Currently Choose location" })).toBeTruthy();
  });

  it("clears a stale GPS city when the current point is outside every live service radius", async () => {
    writeBrowseLocation({ city: "Nagpur", area: "", state: "Maharashtra", lat: 21.1458, lng: 79.0882, source: "gps" });
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      geolocation: { getCurrentPosition: vi.fn((success: PositionCallback) => success({
        coords: { latitude: 19.076, longitude: 72.8777 },
      } as unknown as GeolocationPosition)) },
    });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(await screen.findByText(/Abhi aapke area me service nahi hai\. Nearest: Pune/)).toBeTruthy();
    expect(readSavedBrowseLocation()).toBeNull();
  });

  it("keeps Mumbai coordinates unsupported, shows the nearest-service message, and leaves the header unset", async () => {
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      geolocation: { getCurrentPosition: vi.fn((success: PositionCallback) => success({
        coords: { latitude: 19.07, longitude: 72.87 },
      } as unknown as GeolocationPosition)) },
    });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(await screen.findByText(/Abhi aapke area me service nahi hai\. Nearest:/)).toBeTruthy();
    expect(readBrowseCity()).toBe("");
    expect(readSavedBrowseLocation()).toBeNull();
    expect(screen.getByRole("button", { name: "Change locality. Currently Choose location" })).toBeTruthy();
  });

  it("does not offer a Not now or skip action in the delayed location fallback", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { permissions: { query: vi.fn().mockResolvedValue({ state: "prompt" }) }, geolocation: { getCurrentPosition: vi.fn() } });
    render(<HeaderLocationPicker />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.queryByRole("dialog", { name: "Apni location allow karein" })).toBeNull();
    await act(async () => { vi.advanceTimersByTime(12000); });
    expect(screen.getByRole("dialog", { name: "Apni location allow karein" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow location" })).toBeTruthy();
    expect(screen.queryByText(/Baad me|Not now/i)).toBeNull();
  });

  it("opens the old Change location dialog when geolocation is unsupported", async () => {
    vi.stubGlobal("navigator", { permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) } });
    render(<HeaderLocationPicker />);
    expect(await screen.findByRole("dialog", { name: "Change location" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Detect my location" })).toBeTruthy();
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

  it("does not assign an unsupported GPS point to the nearest service city", () => {
    const mumbai = { lat: 19.076, lng: 72.8777 };
    expect(cityForPoint(mumbai)).toBeNull();
    expect(nearestLiveCity(mumbai)?.city.name).toBe("Pune");
  });

  it.each(["Pipri", "Sawangi", "Salod"])("maps the Wardha locality %s from Places to Wardha", (area) => {
    expect(resolveServiceCityForPlace({ lat: 20.73, lng: 78.61 }, area)?.city.name).toBe("Wardha");
    expect(resolveServiceCityForPlace({ lat: 20.73, lng: 78.61 }, `${area}, Wardha`)?.city.name).toBe("Wardha");
    expect(resolveSeoLocationSlug(area.toLowerCase())?.canonicalSlug).toBe("wardha");
  });

  it.each(["cook-in-pipri", "cook-in-sawangi", "cook-in-salod"])("canonicalizes SEO locality route %s to Wardha", (slug) => {
    expect(resolveSeoLandingPage(slug)?.slug).toBe("cook-in-wardha");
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
