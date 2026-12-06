import type { Product } from "@/shared/models";

export const offlineEndpoint = "/products/offline";
export const syncBatchSize = 250;

export type CatalogHead = Readonly<{ instance: string; revision: string }>;
export type CatalogSnapshot = Readonly<{
  products: readonly Product[];
  nextCursor: string | null;
}>;
export type CatalogChanges = Readonly<{
  changes: readonly {
    id: string;
    product: Product | null;
  }[];
  revision: string;
  more: boolean;
}>;
