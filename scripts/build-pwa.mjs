import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
];

export async function buildPwa(demoOutput, demoFiles) {
  const directory = resolve(demoOutput ?? "public");
  const html = await readFile(
    demoOutput ? join(directory, "index.html") : ".next/server/app/index.html",
    "utf8",
  );
  if (demoOutput) {
    await mkdir(join(directory, "brand"), { recursive: true });
    await Promise.all(
      assets.map((file) =>
        copyFile(join("public", file), join(directory, file)),
      ),
    );
  }
  await rm(join(directory, "pwa"), { recursive: true, force: true });
  const staticPath = demoOutput ? directory : ".next/static";
  const files = (demoFiles ?? (await readdir(staticPath, { recursive: true })))
    .filter((file) => /\.(?:js|css|woff2?)$/.test(file))
    .sort();
  const urls = files.map(
    (file) => (demoOutput ? "/" : "/_next/static/") + file,
  );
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

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await buildPwa();
}
