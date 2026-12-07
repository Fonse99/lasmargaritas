import type { ProductInput } from "@/shared/models";

export const automaticImportSku = "GENERAR";
export const importBatchSize = 20;
export const maxImportRecords = 1000;
export const importWorkbookPath = "/products/import";
export const importFileNameHeader = "X-Import-Filename";

export type ImportSummary = Readonly<{
  id: string;
  total: number;
  processed: number;
  imported: number;
  failed: number;
}>;

export type ImportFailure = Readonly<{
  row: number;
  sku: string;
  name: string;
  reason: string;
}>;

export type ImportRow = Readonly<{
  row: number;
  sku: string;
  name: string;
}> &
  (
    | Readonly<{ product: ProductInput; reason: null }>
    | Readonly<{ product: null; reason: string }>
  );
