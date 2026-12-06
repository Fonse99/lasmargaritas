import type { MeasurementUnit } from "@/shared/units";

export type Permissions = Readonly<{
  read: boolean;
  write: boolean;
  delete: boolean;
}>;

export type User = Readonly<{
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "staff";
  active: boolean;
  version: number;
  permissions: Permissions;
}>;

export type AccountInput = Readonly<{
  username: string;
  displayName: string;
  password: string;
  active: boolean;
  permissions: Permissions;
}>;

export type ProductInput = Readonly<{
  sku: string;
  name: string;
  category: string;
  description: string;
  price: number;
  unit: MeasurementUnit;
  stock: number | null;
}>;

export type Product = ProductInput &
  Readonly<{
    id: string;
    version: number;
    updatedAt: string;
  }>;

export type StockFilter = "available" | "soldOut" | "untracked";

export type CatalogSummary = Readonly<{
  total: number;
  available: number;
  soldOut: number;
  untracked: number;
}>;

export type Catalog = Readonly<{
  products: readonly Product[];
  matches: number;
  nextCursor: string | null;
  summary: CatalogSummary;
}>;

export type AuditEntry = Readonly<{
  id: string;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  occurredAt: string;
}>;

export type ProductSelection = Readonly<{ id: string; version: number }>;
