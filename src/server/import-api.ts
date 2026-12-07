import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "@/shared/errors";
import { maxExcelBytes } from "@/shared/import-rows";
import type { User } from "@/shared/models";
import {
  importFileNameHeader,
  maxImportRecords,
} from "@/shared/product-import";
import { pageQuerySchema } from "@/shared/schemas";
import { readWorkbook } from "@/server/excel";
import {
  bodyBytes,
  fingerprint,
  jsonBody,
  reply,
  requestKey,
  validate,
} from "@/server/http";
import { mutate } from "@/server/mutations";
import {
  importFailures,
  importStatus,
  processImport,
  startImport,
} from "@/server/product-imports";

const processSchema = z.object({
  processed: z.number().int().min(0).max(maxImportRecords),
});
const fileNameSchema = z.string().trim().min(1).max(255);

function importFileName(request: NextRequest) {
  const encoded = request.headers.get(importFileNameHeader);
  if (!encoded) return null;
  try {
    const name = decodeURIComponent(encoded).split(/[/\\]/).at(-1);
    return fileNameSchema.safeParse(name).data ?? null;
  } catch {
    return null;
  }
}

export async function importApi(
  request: NextRequest,
  actor: User,
  path: readonly string[],
) {
  if (!path.length && request.method === "POST") {
    const key = requestKey(request);
    const bytes = await bodyBytes(request, maxExcelBytes);
    const records = await readWorkbook(bytes);
    const fileName = importFileName(request);
    const result = await mutate(
      { actor, key, fingerprint: fingerprint(request, bytes) },
      async (client) => ({
        status: 202,
        data: await startImport(client, actor, records, fileName),
      }),
    );
    return reply(result.data, result.status);
  }
  const [id, operation] = path;
  if (id && path.length <= 2) {
    const job = validate(z.uuid(), id);
    if (request.method === "GET" && path.length === 1) {
      return reply(await importStatus(actor.id, job));
    }
    if (request.method === "POST" && operation === "process") {
      const { processed } = validate(processSchema, await jsonBody(request));
      return reply(await processImport(actor, job, processed));
    }
    if (request.method === "GET" && operation === "errors") {
      const { limit, cursor } = validate(
        pageQuerySchema,
        Object.fromEntries(request.nextUrl.searchParams),
      );
      return reply(await importFailures(actor.id, job, limit, cursor));
    }
  }
  throw new AppError(404, "route_missing", "La ruta solicitada no existe.");
}
