import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "@/shared/errors";
import type { User } from "@/shared/models";
import {
  accountSchema,
  pageQuerySchema,
  versionSchema,
} from "@/shared/schemas";
import {
  accountChange,
  authorize,
  listAccounts,
  listAudit,
  saveAccount,
} from "@/server/accounts";
import {
  fingerprint,
  jsonBody,
  reply,
  requestKey,
  validate,
} from "@/server/http";
import { mutate } from "@/server/mutations";

export async function settingsApi(
  request: NextRequest,
  user: User | null,
  path: readonly string[],
) {
  const actor = authorize(user, "admin");
  const [section, id] = path;
  if (section === "audit" && path.length === 1 && request.method === "GET") {
    const query = validate(
      pageQuerySchema,
      Object.fromEntries(request.nextUrl.searchParams),
    );
    const { items, nextCursor } = await listAudit(query);
    return reply({ entries: items, nextCursor });
  }
  if (section === "users" && path.length === 1 && request.method === "GET") {
    const query = validate(
      pageQuerySchema,
      Object.fromEntries(request.nextUrl.searchParams),
    );
    const { items, nextCursor } = await listAccounts(query);
    return reply({ users: items, nextCursor });
  }
  if (
    section === "users" &&
    ((path.length === 1 && request.method === "POST") ||
      (path.length === 2 && request.method === "PATCH"))
  ) {
    const userId = id ? validate(z.uuid(), id) : undefined;
    const body = validate(
      z.object({
        account: accountSchema,
        version: userId ? versionSchema : z.undefined().optional(),
      }),
      await jsonBody(request),
      "Revisa el usuario, los permisos y la longitud de la contraseña.",
    );
    const key = requestKey(request);
    const command = await accountChange(body.account, userId, body.version);
    const result = await mutate(
      {
        actor,
        key,
        fingerprint: fingerprint(request, JSON.stringify(body)),
      },
      async (client) => ({
        status: userId ? 200 : 201,
        data: await saveAccount(client, actor, command),
      }),
    );
    return reply(result.data, result.status);
  }
  throw new AppError(404, "route_missing", "La ruta solicitada no existe.");
}
