export const pageSizes = [10, 20, 50] as const;
export type PageSize = (typeof pageSizes)[number];

export type CursorPage<T> = Readonly<{
  items: readonly T[];
  nextCursor: string | null;
}>;

export function pageParams(size: PageSize, cursor: string | null) {
  const params = new URLSearchParams({ limit: String(size) });
  if (cursor) params.set("cursor", cursor);
  return params;
}
