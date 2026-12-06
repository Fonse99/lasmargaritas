import { z } from "zod";
import type { ZodType } from "zod";
import { AppError } from "@/shared/errors";
import type { CursorPage } from "@/shared/paging";

export function readCursor<T>(cursor: string | undefined, schema: ZodType<T>) {
  if (!cursor) return null;
  try {
    return schema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
  } catch {
    throw new AppError(
      400,
      "invalid_cursor",
      "El cursor no es válido. Vuelve al inicio del listado.",
    );
  }
}

export function cursorPage<T>(
  rows: readonly T[],
  size: number,
  marker: (item: T) => object,
): CursorPage<T> {
  const items = rows.slice(0, size);
  const last = items.at(-1);
  const nextCursor =
    rows.length > size && last
      ? Buffer.from(JSON.stringify(marker(last))).toString("base64url")
      : null;
  return { items, nextCursor };
}

export const productMarker = z.object({
  name: z.string().min(1).max(120),
  id: z.uuid(),
});
export const categoryMarker = z.object({ category: z.string().min(1).max(64) });
export const userMarker = z.object({
  username: z.string().regex(/^[a-z0-9._-]{3,32}$/),
});
export const auditMarker = z.object({
  time: z.iso.datetime({ offset: true }),
  id: z
    .string()
    .regex(/^[1-9][0-9]{0,18}$/)
    .refine((value) => BigInt(value) <= 9223372036854775807n),
});
