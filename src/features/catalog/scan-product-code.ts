import type { DetectedBarcode } from "barcode-detector/ponyfill";
import type { Api } from "@/shared/client";
import type { Catalog } from "@/shared/models";
import { productSchema } from "@/shared/schemas";

// UPC-E omits zeros in four layouts of the equivalent UPC-A code.
function compressUpc(upc: string) {
  if (!/^[01][0-9]{11}$/.test(upc)) return null;
  const maker = upc.slice(1, 6);
  const item = upc.slice(6, 11);
  let body: string;
  if (/^[0-9]{2}[012]00$/.test(maker) && item.startsWith("00")) {
    body = maker.slice(0, 2) + item.slice(2) + maker[2];
  } else if (
    maker.endsWith("00") &&
    /^[0-9]{2}[3-9]/.test(maker) &&
    item.startsWith("000")
  ) {
    body = maker.slice(0, 3) + item.slice(3) + "3";
  } else if (/[1-9]0$/.test(maker) && item.startsWith("0000")) {
    body = maker.slice(0, 4) + item[4] + "4";
  } else if (!maker.endsWith("0") && /^0000[5-9]$/.test(item)) {
    body = maker + item[4];
  } else {
    return null;
  }
  return upc[0] + body + upc[11];
}

export function scannedSkus({ rawValue, format }: DetectedBarcode): string[] {
  const result = productSchema.shape.sku.safeParse(rawValue);
  if (!result.success) return [];
  const sku = result.data;
  if (format !== "ean_13" && format !== "upc_e") return [sku];
  const expanded = /^0\d{12}$/.test(sku) ? sku.slice(1) : sku;
  const compact = format === "upc_e" ? compressUpc(expanded) : null;
  return [...new Set(compact ? [sku, expanded, compact] : [sku, expanded])];
}

export async function resolveScannedSku(
  api: Api,
  codes: readonly string[],
  signal: AbortSignal,
  fallback: string,
) {
  if (codes.length <= 1) return fallback;
  const matches = await Promise.all(
    codes.map(async (sku) => {
      const params = new URLSearchParams({ q: sku, limit: "50" });
      const result = (await api(`/products?${params}`, { signal })) as Catalog;
      return result.products.some((product) => product.sku === sku);
    }),
  );
  return codes[matches.indexOf(true)] ?? fallback;
}
