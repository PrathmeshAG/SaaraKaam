import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
const parseStringField = (filePath, variableName, fieldName) => {
  const source = ts.createSourceFile(filePath, readFileSync(filePath, "utf8"), ts.ScriptTarget.Latest, true);
  let values = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === variableName && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
      values = node.initializer.elements.map((element) => {
        if (!ts.isObjectLiteralExpression(element)) return undefined;
        const property = element.properties.find((item) => ts.isPropertyAssignment(item) && item.name.getText(source).replaceAll('"', "") === fieldName);
        return property && ts.isPropertyAssignment(property) && ts.isStringLiteral(property.initializer) ? property.initializer.text : undefined;
      }).filter(Boolean);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return values;
};
const trades = parseStringField(resolve("src/lib/workers.ts"), "TRADES", "key");
const cities = parseStringField(resolve("src/lib/geo.ts"), "CITIES", "name");
if (!trades.length || !cities.length) throw new Error("Could not read app trade/city configuration for sitemap generation.");
let serviceSlugs = trades;
const apiBase = process.env.VITE_API_URL?.replace(/\/$/, "");
if (apiBase) {
  try {
    const response = await fetch(`${apiBase}/api/categories`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Category API returned ${response.status}`);
    const data = await response.json();
    const activeSlugs = Array.isArray(data.items)
      ? data.items.filter((item) => item && item.active && typeof item.slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)).map((item) => item.slug)
      : [];
    if (activeSlugs.length) serviceSlugs = [...new Set(activeSlugs)];
    else console.warn("Category API returned no active service categories; using legacy sitemap slugs.");
  } catch (error) {
    console.warn("Could not load active service categories for sitemap; using legacy sitemap slugs.", error);
  }
}
const slugify = (value) => value.trim().toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const seoSource = readFileSync(resolve("src/lib/worker-seo.ts"), "utf8");
const seoModule = ts.transpileModule(seoSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { workerProfilePath } = await import(`data:text/javascript;base64,${Buffer.from(seoModule).toString("base64")}`);
const origin = "https://saarakaam.in";
const staticPaths = ["/", "/about", "/explore", "/workers", "/careers", "/locations"];
const landingPaths = serviceSlugs.flatMap((trade) => cities.map((city) => `/${trade}-in-${slugify(city)}`));
let workerPaths = [];
if (apiBase) {
  try {
    const response = await fetch(`${apiBase}/sitemap/workers`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Worker sitemap API returned ${response.status}`);
    const data = await response.json();
    workerPaths = Array.isArray(data.workers) ? data.workers.filter((worker) => worker && /^w_[A-Za-z0-9_-]{1,120}$/.test(worker.id ?? "")).map((worker) => workerProfilePath(worker)) : [];
  } catch (error) {
    console.warn("Could not load public worker profiles for sitemap generation.", error);
  }
}
const paths = [...new Set([...staticPaths, ...landingPaths, ...workerPaths])];
const escapeXml = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...paths.map((path) => `  <url><loc>${escapeXml(origin + path)}</loc></url>`), "</urlset>", ""].join("\n");
writeFileSync(resolve("public/sitemap.xml"), xml, "utf8");
console.log(`Generated sitemap.xml with ${paths.length} URLs, including ${workerPaths.length} public worker profiles, from ${serviceSlugs.length} active service categories and ${cities.length} supported cities.`);
