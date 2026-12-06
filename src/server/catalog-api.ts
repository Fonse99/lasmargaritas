import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "@/shared/errors";
import {
  catalogQuerySchema,
  categoryQuerySchema,
  newProductSchema,
  productNameForCodeSchema,
  productSchema,
  versionSchema,
} from "@/shared/schemas";
import type { User } from "@/shared/models";
import { authorize } from "@/server/accounts";
import {
  fingerprint,
  jsonBody,
  reply,
  requestKey,
  validate,
} from "@/server/http";
import { importApi } from "@/server/import-api";
import { offlineCatalog } from "@/server/offline-catalog";
import { mutate } from "@/server/mutations";
import { releaseProductCode, reserveProductCode } from "@/server/product-codes";
import {
  changeProduct,
  deleteProducts,
  listCategories,
  createProduct,
  listProducts,
} from "@/server/products";

const updateSchema = z.object({
  product: productSchema,
  version: versionSchema,
});
const deleteSchema = z.object({
  version: versionSchema,
  product: z.undefined().optional(),
});

const bulkDeleteSchema = z.object({
  items: z
    .array(z.object({ id: z.uuid(), version: versionSchema }))
    .min(1)
    .max(50)
    .refine(
      (items) => new Set(items.map(({ id }) => id)).size === items.length,
    ),
});

export async function catalogApi(
  request: NextRequest,
  user: User | null,
  path: readonly string[],
) {
  const [, id] = path;
  const method = request.method;
  if (path.length === 1 && method === "GET") {
    authorize(user, "read");
    const params = request.nextUrl.searchParams;
    const stock = params.getAll("stock").filter((value) => value !== "all");
    const category = params.getAll("category").filter(Boolean);
    const query = validate(catalogQuerySchema, {
      ...Object.fromEntries(params),
      stock: [...new Set(stock)],
      category: [...new Set(category)],
    });
    return reply(await listProducts(query));
  }
  if (path.length === 2 && id === "offline" && method === "GET") {
    authorize(user, "read");
    return reply(await offlineCatalog(request.nextUrl.searchParams));
  }
  if (path.length === 2 && id === "categories" && method === "GET") {
    authorize(user, "read");
    const query = validate(
      categoryQuerySchema,
      Object.fromEntries(request.nextUrl.searchParams),
    );
    return reply(await listCategories(query));
  }
  const actor = authorize(user, method === "DELETE" ? "delete" : "write");
  if (path.length === 2 && id === "generate-code" && method === "POST") {
    const input = validate(
      productNameForCodeSchema,
      await jsonBody(request),
      "Escribe el nombre del producto antes de generar un código.",
    );
    const result = await mutate(
      {
        actor,
        key: requestKey(request),
        fingerprint: fingerprint(request, JSON.stringify(input)),
      },
      async (client) => ({
        status: 201,
        data: await reserveProductCode(client, actor.id, input.name),
      }),
    );
    return reply(result.data, result.status);
  }
  if (path.length === 2 && id === "release-code" && method === "POST") {
    const input = validate(
      z.object({ reservationId: z.uuid() }),
      await jsonBody(request),
    );
    const result = await mutate(
      {
        actor,
        key: requestKey(request),
        fingerprint: fingerprint(request, JSON.stringify(input)),
      },
      async (client) => ({
        status: 200,
        data: await releaseProductCode(client, actor.id, input.reservationId),
      }),
    );
    return reply(result.data, result.status);
  }
  if (path.length === 2 && id === "bulk" && method === "DELETE") {
    const input = validate(bulkDeleteSchema, await jsonBody(request));
    const items = [...input.items].sort((first, second) =>
      first.id.localeCompare(second.id),
    );
    const result = await mutate(
      {
        actor,
        key: requestKey(request),
        fingerprint: fingerprint(request, JSON.stringify(items)),
      },
      async (client) => ({
        status: 200,
        data: await deleteProducts(client, actor, items),
      }),
    );
    return reply(result.data, result.status);
  }
  if (id === "import") return importApi(request, actor, path.slice(2));
  if (path.length === 1 && method === "POST") {
    const payload = validate(
      newProductSchema,
      await jsonBody(request),
      "Revisa el SKU, nombre, categoría, precio, unidad de medida y existencias.",
    );
    const result = await mutate(
      {
        actor,
        key: requestKey(request),
        fingerprint: fingerprint(request, JSON.stringify(payload)),
      },
      async (client) => {
        const { reservationId, ...input } = payload;
        const product = await createProduct(
          client,
          actor,
          input,
          reservationId ? { reservationId } : {},
        );
        return { status: 201, data: product };
      },
    );
    return reply(result.data, result.status);
  }
  if (path.length === 2 && (method === "PATCH" || method === "DELETE")) {
    const productId = validate(z.uuid(), id);
    const body = await jsonBody(request);
    const change =
      method === "PATCH"
        ? validate(updateSchema, body)
        : validate(deleteSchema, body);
    const result = await mutate(
      {
        actor,
        key: requestKey(request),
        fingerprint: fingerprint(request, JSON.stringify(change)),
      },
      async (client) => ({
        status: 200,
        data: await changeProduct(client, actor, {
          id: productId,
          version: change.version,
          ...(change.product ? { input: change.product } : {}),
        }),
      }),
    );
    return reply(result.data, result.status);
  }
  throw new AppError(404, "route_missing", "La ruta solicitada no existe.");
}
