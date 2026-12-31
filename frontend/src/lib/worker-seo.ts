const DEVANAGARI = new Map([
  ["अ","a"],["आ","aa"],["इ","i"],["ई","ee"],["उ","u"],["ऊ","oo"],["ऋ","ri"],["ए","e"],["ऐ","ai"],["ओ","o"],["औ","au"],
  ["क","k"],["ख","kh"],["ग","g"],["घ","gh"],["ङ","ng"],["च","ch"],["छ","chh"],["ज","j"],["झ","jh"],["ञ","ny"],["ट","t"],["ठ","th"],["ड","d"],["ढ","dh"],["ण","n"],["त","t"],["थ","th"],["द","d"],["ध","dh"],["न","n"],["प","p"],["फ","ph"],["ब","b"],["भ","bh"],["म","m"],["य","y"],["र","r"],["ल","l"],["व","v"],["श","sh"],["ष","sh"],["स","s"],["ह","h"],["ळ","l"],
  ["ा","a"],["ि","i"],["ी","ee"],["ु","u"],["ू","oo"],["ृ","ri"],["े","e"],["ै","ai"],["ो","o"],["ौ","au"],["ं","n"],["ँ","n"],["ः","h"],["़",""],["्",""],["।"," "],["॥"," "],
]);
const CONSONANTS = new Set("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळ");
const MATRAS = new Set(["ा","ि","ी","ु","ू","ृ","े","ै","ो","ौ"]);
function transliterate(value: string) {
  const chars = [...value]; let out = "";
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]!;
    if (CONSONANTS.has(ch)) {
      out += DEVANAGARI.get(ch) ?? "";
      const next = chars[i + 1];
      if (next === "्") i += 1;
      else if (!MATRAS.has(next ?? "")) out += "a";
    } else out += DEVANAGARI.get(ch) ?? ch;
  }
  return out;
}
export function slugifySeoPart(value: unknown, fallback = "worker"): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return fallback;
  const hasDevanagari = /[\u0900-\u097f]/.test(raw);
  let latin = transliterate(raw).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (hasDevanagari && CONSONANTS.has([...raw].at(-1) ?? "")) latin = latin.replace(/a$/, "");
  return latin.replace(/[^a-z0-9]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || fallback;
}
export function isWorkerId(value: unknown): value is string {
  return typeof value === "string" && /^w_[A-Za-z0-9_-]{1,120}$/.test(value);
}
export function workerIdCandidates(routeValue: unknown): string[] {
  if (isWorkerId(routeValue)) return [routeValue];
  if (typeof routeValue !== "string") return [];
  const candidates: string[] = []; let from = 0;
  while (true) {
    const marker = routeValue.indexOf("-w_", from);
    if (marker < 0) break;
    const candidate = routeValue.slice(marker + 1);
    if (isWorkerId(candidate) && !candidates.includes(candidate)) candidates.push(candidate);
    from = marker + 1;
  }
  return candidates;
}
type WorkerSeoFields = { id: string; name?: string; trade?: string; city?: string; rating?: number; reviews?: number };
export function workerProfileParam(worker: WorkerSeoFields): string {
  return `${slugifySeoPart(worker?.name, "worker")}-${slugifySeoPart(worker?.trade, "service")}-${slugifySeoPart(worker?.city, "city")}-${worker.id}`;
}
export function workerProfilePath(worker: WorkerSeoFields): string {
  return `/workers/${workerProfileParam(worker)}`;
}
export function resolveWorkerProfileUrl(routeValue: string, worker: WorkerSeoFields | null | undefined) {
  if (!worker || !workerIdCandidates(routeValue).includes(worker.id)) return null;
  const canonicalParam = workerProfileParam(worker);
  return { canonicalParam, canonicalPath: workerProfilePath(worker), redirect: routeValue !== canonicalParam };
}
export function workerSeoMetadata(worker: WorkerSeoFields) {
  const name = typeof worker.name === "string" && worker.name.trim() ? worker.name.trim() : "Local worker";
  const category = slugifySeoPart(worker.trade, "service").replace(/-/g, " ");
  const city = typeof worker.city === "string" && worker.city.trim() ? worker.city.trim() : "your area";
  const label = category.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  const title = `${name} - ${label} in ${city} | SaaraKaam`;
  const description = `View ${name}'s ${label.toLowerCase()} profile in ${city}. Check experience, services and availability, then book through SaaraKaam.`;
  const canonical = `https://saarakaam.in${workerProfilePath(worker)}`;
  const structuredData = {
    "@context": "https://schema.org", "@type": "ProfessionalService",
    name: `${name} - ${label} in ${city}`, description, url: canonical, serviceType: label,
    areaServed: { "@type": "City", name: city },
    address: { "@type": "PostalAddress", addressLocality: city, addressCountry: "IN" },
    provider: { "@type": "Person", name, jobTitle: label },
    ...(Number(worker.reviews) > 0 && Number.isFinite(Number(worker.rating)) && Number(worker.rating) > 0 && Number(worker.rating) <= 5
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(worker.rating), reviewCount: Number(worker.reviews), bestRating: 5, worstRating: 1 } } : {}),
  };
  return { title, description, canonical, structuredData };
}

export function workerProfileRedirectHref(
  canonicalPath: string,
  search: { again?: string; urgent?: boolean },
): string {
  const query = new URLSearchParams();
  if (search.again) query.set("again", search.again);
  if (search.urgent) query.set("urgent", "true");
  const queryString = query.toString();
  return queryString ? `${canonicalPath}?${queryString}` : canonicalPath;
}
