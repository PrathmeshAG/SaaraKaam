import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

// A stand-in for Google Maps, so the test needs no network or key.
const made = vi.hoisted(() => ({
  maps: [] as { listeners: Record<string, () => void> }[],
  markers: [] as { draggable?: boolean }[],
}));
vi.mock("@/lib/google-maps", () => ({
  mapsConfigured: true,
  loadGoogleMaps: async () => ({
    Map: class {
      constructor(el: HTMLElement) {
        el.setAttribute("data-fake-map", "1");
        made.maps.push({ listeners: {} });
      }
      addListener(event: string, callback: () => void) {
        const map = made.maps.at(-1);
        if (map) map.listeners[event] = callback;
      }
      getCenter() {
        return { lat: () => 21.1458, lng: () => 79.0882 };
      }
      setCenter() {}
      setZoom() {}
    },
    Marker: class {
      constructor(o: { draggable?: boolean }) {
        made.markers.push({ draggable: Boolean(o.draggable) });
      }
      addListener() {}
      setPosition() {}
      getPosition() {
        return null;
      }
    },
    Geocoder: class {
      async geocode() {
        return { results: [] };
      }
    },
  }),
}));

describe("map pin", () => {
  it("draws a read-only map with the pin for the worker", async () => {
    const { PinView } = await import("@/components/location-pin-picker");
    const { container, unmount } = render(<PinView pin={{ lat: 21.1458, lng: 79.0882 }} />);
    await waitFor(() => expect(container.querySelector("[data-fake-map]")).toBeTruthy());
    await waitFor(() => expect(made.markers).toHaveLength(1));
    expect(made.markers[0]?.draggable).toBe(false); // read-only for the worker
    unmount();
  });

  it("commits a single pin update when the customer releases the map", async () => {
    const { LocationPinPicker } = await import("@/components/location-pin-picker");
    const picked = vi.fn();
    const { container } = render(
      <LocationPinPicker value={null} city="Nagpur" onPick={picked} />,
    );
    await waitFor(() => expect(container.querySelector("[data-fake-map]")).toBeTruthy());
    const map = made.maps.at(-1);
    expect(map?.listeners["idle"]).toBeUndefined();
    act(() => map?.listeners["dragend"]?.());
    await waitFor(() => expect(picked).toHaveBeenCalledTimes(1));
  });

  it("hides the current-location control when the booking is for someone else", async () => {
    const { LocationPinPicker } = await import("@/components/location-pin-picker");
    const { container, queryByRole } = render(
      <LocationPinPicker value={null} city="Nagpur" showCurrentLocation={false} onPick={vi.fn()} />,
    );
    await waitFor(() => expect(container.querySelector("[data-fake-map]")).toBeTruthy());
    expect(queryByRole("button", { name: /use my current location/i })).toBeNull();
  });

  it("draws the picker with a fixed centre pin and disables search until there is something to search", async () => {
    const { LocationPinPicker } = await import("@/components/location-pin-picker");
    const picked = vi.fn();
    const { container, getByRole } = render(
      <LocationPinPicker value={null} city="Nagpur" onPick={picked} />,
    );
    await waitFor(() => expect(container.querySelector("[data-fake-map]")).toBeTruthy());
    expect(getByRole("button", { name: /search/i })).toHaveProperty("disabled", true);
    expect(getByRole("button", { name: /use my current location/i })).toBeTruthy();
    expect(picked).not.toHaveBeenCalled();
  });
});

describe("pin rules", () => {
  it("only a real spot inside India is a valid pin", async () => {
    const { validPin, pinLink, directionsLink } = await import("@/lib/place");
    expect(validPin({ lat: 21.1458, lng: 79.0882 })).toBe(true);
    expect(validPin({ lat: 0, lng: 0 })).toBe(false);
    expect(validPin({ lat: 51.5, lng: -0.12 })).toBe(false);
    expect(validPin(null)).toBe(false);
    expect(pinLink({ lat: 21.1, lng: 79.2 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=21.1,79.2",
    );
    expect(directionsLink({ lat: 21.1, lng: 79.2 })).toContain("destination=21.1,79.2");
  });
});
