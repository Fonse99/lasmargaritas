"use client";

import { useRef, useState } from "react";
import { AppError } from "@/shared/errors";
import type { Api } from "@/shared/client";

type PendingRequest = Readonly<{
  path: string;
  method: string;
  body: BodyInit | null;
  key: string;
}>;

export function useMutation(api: Api) {
  const pending = useRef<PendingRequest | null>(null);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);

  async function send<T>(path: string, options: RequestInit): Promise<T> {
    if (inFlight.current)
      throw new AppError(409, "in_progress", "Hay una operación en curso.");
    const body = options.body ?? null;
    const method = options.method ?? "POST";
    const previous = pending.current;
    const key =
      previous &&
      previous.path === path &&
      previous.method === method &&
      previous.body === body
        ? previous.key
        : crypto.randomUUID();

    pending.current = { path, method, body, key };
    inFlight.current = true;
    setBusy(true);
    const headers = new Headers(options.headers);
    headers.set("Idempotency-Key", key);
    try {
      const result = await api(path, { ...options, headers });
      pending.current = null;
      return result as T;
    } catch (error) {
      if (error instanceof AppError && error.status < 500)
        pending.current = null;
      throw error;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return { send, busy };
}
