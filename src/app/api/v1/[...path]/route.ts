import type { NextRequest } from "next/server";
import { AppError } from "@/shared/errors";
import { loginSchema } from "@/shared/schemas";
import {
  currentUser,
  endSession,
  sessionCookie,
  startSession,
} from "@/server/accounts";
import { catalogApi } from "@/server/catalog-api";
import { database } from "@/server/db";
import {
  errorReply,
  jsonBody,
  reply,
  requireOrigin,
  validate,
} from "@/server/http";
import { settingsApi } from "@/server/settings-api";

type Context = { params: Promise<{ path: string[] }> };

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.APP_ORIGIN?.startsWith("https://") ?? true,
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}

async function handle(request: NextRequest, context: Context) {
  try {
    const { path } = await context.params;
    const [section, operation] = path;
    const method = request.method;
    if (method !== "GET") requireOrigin(request);
    const token = request.cookies.get(sessionCookie)?.value;
    if (section === "health" && path.length === 1 && method === "GET") {
      await database().query("SELECT 1 FROM schema_migrations LIMIT 1");
      return reply({ status: "ok" });
    }
    if (section === "session" && path.length === 2 && method === "POST") {
      if (operation === "login") {
        const { username, password } = validate(
          loginSchema,
          await jsonBody(request),
          "Escribe tu usuario y contraseña.",
        );
        const address =
          process.env.TRUST_PROXY === "true"
            ? (request.headers.get("x-real-ip") ?? "local")
            : "local";
        const { token: sessionToken, sessionSeconds } = await startSession(
          username,
          password,
          address,
        );
        const response = reply({ user: await currentUser(sessionToken) });
        response.cookies.set(
          sessionCookie,
          sessionToken,
          cookieOptions(sessionSeconds),
        );
        return response;
      }
      if (operation === "logout") {
        await endSession(token);
        const response = reply({ user: null });
        response.cookies.set(sessionCookie, "", cookieOptions(0));
        return response;
      }
    }
    const user = await currentUser(token);
    if (section === "session" && path.length === 1 && method === "GET")
      return reply({ user });
    if (section === "products") return await catalogApi(request, user, path);
    if (section === "users" || section === "audit")
      return await settingsApi(request, user, path);
    throw new AppError(404, "route_missing", "La ruta solicitada no existe.");
  } catch (error) {
    return errorReply(error);
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
