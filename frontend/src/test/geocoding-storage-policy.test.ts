import { describe, expect, it, vi } from "vitest";

const { geocode } = vi.hoisted(() => ({ geocode: vi.fn() }));

vi.mock("@/lib/google-maps", () => ({
  loadGoogleMaps: async () => ({
    Geocoder: class {
      geocode(request: unknown) {
        return geocode(request);
      }
    },
  }),
}));

import { searchPlaces } from "@/lib/place";

describe("Google Geocoding result storage boundary", () => {
  it("exposes only transient coordinates for map centering, never address or locality fields", async () => {
    geocode.mockResolvedValue({
      results: [{
        types: ["locality"],
        formatted_address: "Pune, Maharashtra, India",
        address_components: [{ long_name: "Pune", types: ["locality"] }],
        geometry: { location: { lat: () => 18.5204, lng: () => 73.8567 } },
      }],
    });

    const results = await searchPlaces("Pune");

    expect(results).toEqual([{ lat: 18.5204, lng: 73.8567 }]);
    expect(results[0]).not.toHaveProperty("label");
    expect(results[0]).not.toHaveProperty("area");
    expect(results[0]).not.toHaveProperty("city");
    expect(results[0]).not.toHaveProperty("formatted_address");
  });

});
