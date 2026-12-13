import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocationPinPicker } from "@/components/location-pin-picker";
import { locate } from "@/lib/place";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("manual customer location fallback", () => {
  it("does not strand customers when browser location permission is denied", async () => {
    const getCurrentPosition = vi.fn((_success: PositionCallback, error: PositionErrorCallback) => {
      error({ code: 1, message: "Permission denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
    });
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });

    await expect(locate()).rejects.toThrow(/Location is blocked for this site/);

    render(
      <LocationPinPicker
        value={null}
        city="Nagpur"
        showCurrentLocation
        showPinAddress={false}
        onPick={() => {}}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Search village, town or area" })).toBeTruthy();
  });

  it("requires an explicit click to reconfirm an existing saved pin", () => {
    const onPick = vi.fn();
    render(
      <LocationPinPicker
        value={{ lat: 18.5204, lng: 73.8567 }}
        city="Pune"
        showCurrentLocation={false}
        onPick={onPick}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirm this pin" }));
    expect(onPick).toHaveBeenCalledWith({ lat: 18.5204, lng: 73.8567 });
  });
});
