"use client";

import { useEffect, useState } from "react";
import { json, message } from "@/shared/client";
import type { Api } from "@/shared/client";
import { AppError } from "@/shared/errors";
import {
  importFileNameHeader,
  importWorkbookPath,
} from "@/shared/product-import";
import type { ImportSummary } from "@/shared/product-import";
import { useMutation } from "@/shared/use-mutation";

function storedId(key: string) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(key, id);
    else window.sessionStorage.removeItem(key);
  } catch {
    // The current job can continue in memory when browser storage is unavailable.
  }
}

export function useProductImport(api: Api, userId: string, enabled: boolean) {
  const storageKey = `catalog-import:${userId}`;
  const [resumeId, setResumeId] = useState(() =>
    enabled ? storedId(storageKey) : null,
  );
  const [job, setJob] = useState<ImportSummary | null>(null);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const { send, busy: uploading } = useMutation(api);
  const completed = Boolean(job && job.processed === job.total);
  const active = uploading || Boolean(resumeId && !completed);

  useEffect(() => {
    if (!enabled || !resumeId || completed || error) return;
    const controller = new AbortController();
    const path = `${importWorkbookPath}/${resumeId}`;
    const options = job ? json("POST", { processed: job.processed }) : {};
    api(job ? `${path}/process` : path, {
      ...options,
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted) return;
        const summary = response as ImportSummary;
        setJob(summary);
        if (summary.imported && summary.processed === summary.total) {
          setRevision((value) => value + 1);
        }
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (caught instanceof AppError && caught.status === 404) {
          remember(storageKey, null);
          setResumeId(null);
        }
        setError(message(caught));
      });
    return () => controller.abort();
  }, [api, completed, enabled, error, job, resumeId, storageKey]);

  async function start(file: File) {
    setError("");
    try {
      const summary = await send<ImportSummary>(importWorkbookPath, {
        method: "POST",
        body: file,
        headers: { [importFileNameHeader]: encodeURIComponent(file.name) },
      });
      remember(storageKey, summary.id);
      setResumeId(summary.id);
      setJob(summary);
      if (summary.imported && summary.processed === summary.total)
        setRevision((value) => value + 1);
    } catch (caught) {
      setError(message(caught));
    }
  }

  function close() {
    setVisible(false);
    if (active) return;
    remember(storageKey, null);
    setResumeId(null);
    setJob(null);
    setError("");
  }

  return {
    active,
    completed,
    error,
    job,
    revision,
    uploading,
    visible,
    open: () => setVisible(true),
    close,
    retry: () => setError(""),
    start,
  };
}
