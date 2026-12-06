import { AppError } from "@/shared/errors";

export type Api = (path: string, options?: RequestInit) => Promise<unknown>;

export const request: Api = async (path, options) => {
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new AppError(
      response.status,
      data.code ?? "request_failed",
      data.message ?? "No se pudo completar la operación.",
      data.details,
    );
  }
  return data;
};

export function json(method: string, payload: object): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

export function message(error: unknown) {
  return error instanceof AppError
    ? error.message
    : "No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.";
}
