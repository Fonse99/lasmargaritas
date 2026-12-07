import { createHash } from "node:crypto";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const assets = [
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-192.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
  "favicon.ico",
  "favicon.svg",
  "brand/logo-horizontal-blanco.svg",
  "brand/logo-horizontal-color.svg",
  "brand/isotipo-color.svg",
  "plantilla-productos.xlsx",
  "scanner/zxing_reader.wasm",
];

async function buildPwa() {
  const directory = "public";
  const html = await readFile(".next/server/app/index.html", "utf8");
  await rm(join(directory, "pwa"), { recursive: true, force: true });
  const staticPath = ".next/static";
  const files = (await readdir(staticPath, { recursive: true }))
    .filter((file) => /\.(?:js|css|woff2?)$/.test(file))
    .sort();
  const urls = files.map((file) => "/_next/static/" + file);
  const worker = await readFile(
    new URL("pwa-worker.mjs", import.meta.url),
    "utf8",
  );
  const hash = createHash("sha256").update(worker).update(html);
  for (const file of files) hash.update(await readFile(join(staticPath, file)));
  for (const file of assets) hash.update(await readFile(join(directory, file)));
  const cache = "las-margaritas-pwa-" + hash.digest("hex").slice(0, 16);
  await writeFile(
    join(directory, "sw.js"),
    worker
      .replace('"PWA_CACHE"', JSON.stringify(cache))
      .replace(
        'JSON.parse("PWA_ASSETS")',
        JSON.stringify([...urls, ...assets.map((file) => "/" + file)]),
      )
      .replace('"PWA_APP_SHELL"', () => JSON.stringify(html)),
  );
}

await buildPwa();
