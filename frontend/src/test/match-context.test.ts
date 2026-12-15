import { describe, expect, it } from "vitest";
import { matchContext } from "@/lib/match-context";
import { recommendWorkers } from "@/lib/recommend";
import { serveability, type Worker } from "@/lib/workers";

const worker = (city: string) =>
  ({
    id: city, name: "Test Worker", city, trade: "plumber", accepting: true, rating: 4.5, reviews: 2, jobsDone: 2,
    responseMins: 5, serviceAreas: [], area: "",
    travel: { mode: "local", localRadiusKm: 10, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
  }) as unknown as Worker;

describe.each([
  ["Nagpur", "Wardha"],
  ["Wardha", "Nagpur"],
])("profile %s, header %s", (profileCity, headerCity) => {
  const profile = { city: profileCity, locality: "Home area", lat: 21.1, lng: 79.0 };
  const browse = { city: headerCity, area: "", state: "Maharashtra", lat: null, lng: null };
  const ctx = matchContext(profile, browse);

  it("uses the header city and drops the profile pin and area", () => {
    expect(ctx).toEqual({ city: headerCity, area: "", lat: undefined, lng: undefined });
  });

  it("never treats a profile-city worker as local", () => {
    const all = [worker(profileCity), worker(headerCity)];
    expect(recommendWorkers(all, { ...ctx, bookedWorkerIds: [], bookedTrades: [] }).map((w) => w.city)).toEqual([headerCity]);
    expect(serveability(worker(profileCity), ctx.city).kind).not.toBe("local");
  });
});

it("does not fall back to the profile when no browse location is picked", () => {
  expect(matchContext({ city: "Nagpur", locality: "Sadar", lat: 21.1, lng: 79.0 }, null)).toEqual({
    city: "", area: "", lat: undefined, lng: undefined,
  });
});
