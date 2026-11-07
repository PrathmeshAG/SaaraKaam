import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

describe("map pin", () => {
  it("draws a read-only map with the pin for the worker", async () => {
    const { PinView } = await import("@/components/location-pin-picker");
    const { container, unmount } = render(<PinView pin={{ lat: 21.1458, lng: 79.0882 }} />);
    await waitFor(() => expect(container.querySelector(".leaflet-container")).toBeTruthy());
    expect(container.querySelectorAll(".leaflet-marker-icon")).toHaveLength(1);
    unmount();
  });

  it("draws the picker with a draggable pin, and search is off until there is something to search", async () => {
    const { LocationPinPicker } = await import("@/components/location-pin-picker");
    const picked = vi.fn();
    const { container, getByRole } = render(
      <LocationPinPicker value={null} city="Nagpur" onPick={picked} />,
    );
    await waitFor(() => expect(container.querySelector(".leaflet-container")).toBeTruthy());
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
