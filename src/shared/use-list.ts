"use client";

import { useEffect, useState } from "react";
import { message } from "@/shared/client";
import type { Api } from "@/shared/client";

type ListResult<T> = Readonly<{ key: string; data?: T; error?: string }>;

export function useList<T>(
  api: Api,
  url: string | null,
  revision: number,
  delay = 0,
) {
  const key = `${revision}:${url}`;
  const [result, setResult] = useState<ListResult<T>>();
  useEffect(() => {
    if (url === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = (await api(url, { signal: controller.signal })) as T;
        if (!controller.signal.aborted) setResult({ key, data });
      } catch (caught) {
        if (!controller.signal.aborted)
          setResult({ key, error: message(caught) });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, key, url, delay]);

  const current = result?.key === key ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: url !== null && !current,
  };
}
