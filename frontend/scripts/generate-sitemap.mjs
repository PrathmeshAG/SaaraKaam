import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const dataPath = resolve("src/data/seoLocations.ts");
const source = readFileSync(dataPath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
});
const dataUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
const { SEO_LANDING_PAGES } = await import(dataUrl);

const origin = "https://saarakaam.in";
const staticPaths = ["/", "/about", "/explore", "/workers", "/careers", "/locations"];
const landingPaths = SEO_LANDING_PAGES.map((page) => `/${page.slug}`);
const paths = [...new Set([...staticPaths, ...landingPaths])];
const escapeXml = (value) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...paths.map((path) => `  <url><loc>${escapeXml(origin + path)}</loc></url>`),
  "</urlset>",
  "",
].join("\n");

writeFileSync(resolve("public/sitemap.xml"), xml, "utf8");
console.log(`Generated sitemap.xml with ${paths.length} URLs.`);
