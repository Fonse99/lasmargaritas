import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import type { ZodType } from "zod";
import { AppError } from "@/shared/errors";

export function reply(data: object, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function validate<T>(
  schema: ZodType<T>,
  value: unknown,
  message = "Revisa los datos enviados.",
) {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(422, "invalid_fields", message);
  return result.data;
}

export async function bodyBytes(request: NextRequest, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) {
    throw new AppError(
      413,
      "body_size",
      "El archivo o los datos superan el tamaño permitido.",
    );
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (!reader) return Buffer.alloc(0);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new AppError(
          413,
          "body_size",
          "El archivo o los datos superan el tamaño permitido.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function jsonBody(request: NextRequest): Promise<unknown> {
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    throw new AppError(
      415,
      "content_type",
      "La solicitud debe enviar datos JSON.",
    );
  }
  const buffer = await bodyBytes(request, 16 * 1024);
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new AppError(
      400,
      "invalid_json",
      "No se pudieron leer los datos de la solicitud.",
    );
  }
}

export function requireOrigin(request: NextRequest) {
  const received = request.headers.get("origin");
  const origin = process.env.APP_ORIGIN;
  const lanOrigin = process.env.APP_LAN_ORIGIN;
  if (!origin || !received || (received !== origin && received !== lanOrigin)) {
    throw new AppError(
      403,
      "invalid_origin",
      "La solicitud debe provenir del sitio autorizado.",
    );
  }
}

export function requestKey(request: NextRequest) {
  const result = z.uuid().safeParse(request.headers.get("idempotency-key"));
  if (!result.success)
    throw new AppError(
      400,
      "request_key",
      "La operación requiere una clave de idempotencia UUID.",
    );
  return result.data;
}

export function fingerprint(request: NextRequest, value: Buffer | string) {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) throw new Error("APP_SECRET is required");
  return createHmac("sha256", secret)
    .update(`${request.method} ${request.nextUrl.pathname}\n`)
    .update(value)
    .digest("hex");
}

export function errorReply(error: unknown) {
  if (error instanceof AppError) {
    return reply(
      { code: error.code, message: error.message, details: error.details },
      error.status,
    );
  }
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "23505"
  ) {
    const isUser =
      "constraint" in error && error.constraint === "users_username_key";
    return reply(
      {
        code: isUser ? "username_exists" : "sku_exists",
        message: isUser
          ? "Ese nombre de usuario ya está registrado."
          : "Ese SKU ya está registrado.",
      },
      409,
    );
  }
  const traceId = crypto.randomUUID();
  process.stderr.write(
    `API failure [${traceId}] ${error instanceof Error ? error.name : "Error"}\n`,
  );
  return reply(
    {
      code: "internal",
      message: "No se pudo completar la solicitud. Vuelve a intentarlo.",
      traceId,
    },
    500,
  );
}
