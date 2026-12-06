import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { build } from "esbuild";
import { buildPwa } from "./build-pwa.mjs";

const output = resolve(process.argv[2] || "demo-dist");
await mkdir(output, { recursive: true });
const template = await readFile("public/plantilla-productos.xlsx");
const { metafile } = await build({
  entryPoints: { app: "demo/entry.tsx" },
  entryNames: "[name]-[hash]",
  outdir: output,
  jsx: "automatic",
  bundle: true,
  splitting: true,
  minify: true,
  metafile: true,
  format: "esm",
  target: ["es2022"],
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_CATALOG_TEMPLATE": JSON.stringify(
      template.toString("base64"),
    ),
  },
});
const files = Object.entries(metafile.outputs);
const entry = files.find(([, file]) => file.entryPoint === "demo/entry.tsx");
if (!entry?.[1].cssBundle) throw new Error("Missing demo entry point or CSS");
const script = relative(output, resolve(entry[0]));
const stylesheet = relative(output, resolve(entry[1].cssBundle));
await writeFile(
  resolve(output, "index.html"),
  `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#14243f">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/favicon.ico">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<title>Las Margaritas | Demo del catálogo</title>
<link rel="stylesheet" href="/${stylesheet}">
</head>
<body>
<div id="root"></div>
<script type="module" src="/${script}"></script>
</body>
</html>
`,
);
await buildPwa(
  output,
  files.map(([file]) => relative(output, resolve(file))),
);
