import { describe, expect, it } from "vitest";
import { CITIES, cityDistanceKm, findCity } from "@/lib/geo";

describe("Hinganghat supported city", () => {
  it("is present in the frontend supported-city list with its city-centre coordinates", () => {
    const city = findCity("Hinganghat");
    expect(CITIES.map((entry) => entry.name)).toContain("Hinganghat");
    expect(city).toMatchObject({
      name: "Hinganghat",
      state: "Maharashtra",
      lat: 20.5484,
      lng: 78.8411,
    });
  });

  it("participates in city-distance calculations", () => {
    expect(cityDistanceKm("Hinganghat", "Wardha")).toBeGreaterThan(0);
    expect(cityDistanceKm("hinganghat", "HINGANGHAT")).toBe(0);
  });
});
