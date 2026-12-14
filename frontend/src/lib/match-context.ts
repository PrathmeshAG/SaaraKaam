import type { BrowseLocation } from "./browse-location";

type ProfileLocation = { city: string; locality: string; lat?: number | undefined; lng?: number | undefined };

/**
 * Where to look for workers. The city picked in the header wins. The profile's area and map pin
 * are used only when the profile is in that same city.
 */
export function matchContext(profile: ProfileLocation, browse: BrowseLocation | null, cityOverride?: string) {
  const city = cityOverride?.trim() || browse?.city || profile.city.trim();
  const is = (other: string) => other.trim().toLowerCase() === city.toLowerCase();
  const picked = browse && is(browse.city) ? browse : null;
  const own = is(profile.city);
  const pin =
    picked && picked.lat !== null && picked.lng !== null
      ? { lat: picked.lat, lng: picked.lng }
      : own && typeof profile.lat === "number" && typeof profile.lng === "number"
        ? { lat: profile.lat, lng: profile.lng }
        : null;
  return { city, area: picked?.area || (own ? profile.locality : ""), lat: pin?.lat, lng: pin?.lng };
}
