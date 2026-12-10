import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { isValidCityName, normalizeCityName } from "@/lib/geo";

/**
 * Read only the temporary browse-city cookie on the server.
 * Keeping getRequestHeader inside the server-function handler prevents the
 * server-only API from entering the client route bundle.
 */
export const getLegacyBrowseCity = createServerFn({ method: "GET" }).handler(async () => {
  const cookieHeader = getRequestHeader("cookie") ?? "";
  const cookieValue = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("saarakaam:browse-city="))
    ?.slice("saarakaam:browse-city=".length);

  let city = "";
  try {
    city = cookieValue ? decodeURIComponent(cookieValue) : "";
  } catch {
    return "";
  }

  return isValidCityName(city) ? normalizeCityName(city) : "";
});
