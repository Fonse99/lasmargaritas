import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";

// Use the reader resolved by the decoder so the binary matches its JavaScript.
const detectorRequire = createRequire(import.meta.resolve("barcode-detector"));
const reader = detectorRequire.resolve("zxing-wasm/reader/zxing_reader.wasm");
const directory = new URL("../public/scanner/", import.meta.url);

await mkdir(directory, { recursive: true });
await copyFile(reader, new URL("zxing_reader.wasm", directory));
