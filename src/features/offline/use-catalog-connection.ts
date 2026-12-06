"use client";

import { useEffect, useMemo, useState } from "react";
import { fromOfflineCopy } from "@/features/offline/offline-api";
import {
  clearOfflineCopy,
  offlineCopy,
} from "@/features/offline/offline-store";
import type { OfflineCopy } from "@/features/offline/offline-store";
import { canDownloadCatalog } from "@/features/offline/offline-sync";
import { message } from "@/shared/client";
import type { Api } from "@/shared/client";
import { AppError } from "@/shared/errors";
import type { User } from "@/shared/models";

const pendingLogout = "las-margaritas-pending-logout";

export function useCatalogConnection(api: Api) {
  const [user, setUser] = useState<User | null | undefined>();
  const [copy, setCopy] = useState<OfflineCopy>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const activeApi = useMemo(
    () => (copy ? fromOfflineCopy(copy) : api),
    [api, copy],
  );

  useEffect(() => {
    let active = true;
    let running = false;
    async function check() {
      if (running) return;
      running = true;
      try {
        if (localStorage.getItem(pendingLogout)) {
          await api("/session/logout", {
            method: "POST",
            signal: AbortSignal.timeout(4500),
          });
          localStorage.removeItem(pendingLogout);
        }
        const { user: onlineUser } = (await api("/session", {
          signal: AbortSignal.timeout(4500),
        })) as { user: User | null };
        if (!active) return;
        void clearOfflineCopy(
          canDownloadCatalog(onlineUser) ? onlineUser?.id : undefined,
        ).catch(() => undefined);
        setUser(onlineUser);
        setCopy(undefined);
        setError("");
      } catch (caught) {
        const denied =
          caught instanceof AppError && [401, 403].includes(caught.status);
        const local = denied
          ? undefined
          : await offlineCopy().catch(() => undefined);
        if (!active) return;
        if (local?.user) {
          setUser(local.user);
          setCopy(local);
          setError("");
        } else {
          if (denied) void clearOfflineCopy().catch(() => undefined);
          setCopy(undefined);
          setUser((current) => (current === null ? null : undefined));
          setError(message(caught));
        }
      } finally {
        running = false;
      }
    }
    const visible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    window.addEventListener("online", visible);
    window.addEventListener("offline", visible);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(visible, 30_000);
    return () => {
      active = false;
      window.removeEventListener("online", visible);
      window.removeEventListener("offline", visible);
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(timer);
    };
  }, [api, attempt]);

  function login(next: User) {
    localStorage.removeItem(pendingLogout);
    setAttempt((value) => value + 1);
    void clearOfflineCopy(canDownloadCatalog(next) ? next.id : undefined).catch(
      () => undefined,
    );
    setUser(next);
    setCopy(undefined);
    setError("");
  }

  async function logout() {
    try {
      if (copy) localStorage.setItem(pendingLogout, "true");
      else await api("/session/logout", { method: "POST" });
      await clearOfflineCopy();
      setUser(null);
      setCopy(undefined);
      setError("");
      return true;
    } catch (caught) {
      setError(message(caught));
      return false;
    }
  }

  return {
    user,
    copy,
    error,
    activeApi,
    login,
    logout,
    useCopy: setCopy,
    retry: () => setAttempt((value) => value + 1),
  };
}
