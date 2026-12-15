import type { BrowseLocation } from "./browse-location";

/** Customer matching may only use the explicit browse-location store (or an explicit service URL city). */
export function matchContext(browse: BrowseLocation | null, cityOverride?: string) {
  const city = cityOverride?.trim() || browse?.city || "";
  const picked = browse && browse.city.trim().toLowerCase() === city.toLowerCase() ? browse : null;
  return {
    city,
    area: picked?.area || "",
    lat: picked?.lat ?? undefined,
    lng: picked?.lng ?? undefined,
  };
}
