import { findCity, normalizeCityName } from "@/lib/geo";

/**
 * Existing workers may keep their saved legacy city while editing other profile fields.
 * New workers and city changes must use the current supported-city list.
 */
export function canSaveWorkerCity(city: string, savedCity = ""): boolean {
  if (findCity(city)) return true;
  const normalized = normalizeCityName(city).toLocaleLowerCase();
  return Boolean(savedCity) && normalized === normalizeCityName(savedCity).toLocaleLowerCase();
}
