"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import { formatSyncTime } from "@/features/offline/format-sync-time";
import { clearOfflineCopy } from "@/features/offline/offline-store";
import type { OfflineCopy } from "@/features/offline/offline-store";
import { syncOffline } from "@/features/offline/offline-sync";
import { message } from "@/shared/client";
import type { Api } from "@/shared/client";
import { AppError } from "@/shared/errors";

function waitForOfflineShell() {
  return new Promise<void>((resolve, reject) => {
    const serviceWorker = navigator.serviceWorker;
    const timeout = AbortSignal.timeout(12000);
    let channel: MessageChannel | undefined;

    function cleanup() {
      channel?.port1.close();
      serviceWorker.removeEventListener("controllerchange", check);
      timeout.removeEventListener("abort", unavailable);
    }

    function unavailable() {
      cleanup();
      reject(
        new AppError(
          503,
          "offline_shell",
          "La app aún se está preparando. Recarga la página conectada y vuelve a intentarlo.",
        ),
      );
    }

    function check() {
      const worker = serviceWorker.controller;
      if (!worker) return;
      channel?.port1.close();
      channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        if (data !== "workspace-shell-ready") return;
        cleanup();
        resolve();
      };
      worker.postMessage("check-workspace-shell", [channel.port2]);
    }

    serviceWorker.addEventListener("controllerchange", check);
    timeout.addEventListener("abort", unavailable);
    check();
  });
}

type Props = Readonly<{
  api: Api;
  userId: string;
  visible: boolean;
  localCopy?: OfflineCopy;
  onUseCopy: (copy: OfflineCopy) => void;
}>;

export function OfflineSettings({
  api,
  userId,
  visible,
  localCopy,
  onUseCopy,
}: Props) {
  const [copy, setCopy] = useState<OfflineCopy | undefined>();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const running = useRef(false);
  const supported =
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "indexedDB" in window &&
    "serviceWorker" in navigator &&
    Boolean(navigator.locks);
  const synchronize = useCallback(
    async (manual: boolean) => {
      if (localCopy || !supported || running.current) return;
      running.current = true;
      if (manual) {
        setError("");
        setProgress(0);
      }
      try {
        if (manual) {
          await waitForOfflineShell();
          void navigator.storage?.persist?.().catch(() => undefined);
        }
        const result = await syncOffline(api, userId, manual, (count) => {
          if (manual) setProgress(count);
        });
        setCopy(result?.userId === userId ? result : undefined);
      } catch (caught) {
        if (caught instanceof AppError && [401, 403].includes(caught.status)) {
          await clearOfflineCopy().catch(() => undefined);
          setCopy(undefined);
        }
        if (manual) {
          setError(
            caught instanceof DOMException &&
              caught.name === "QuotaExceededError"
              ? "El teléfono no tiene espacio suficiente para guardar la copia."
              : message(caught),
          );
        }
      } finally {
        running.current = false;
        if (manual) setProgress(null);
      }
    },
    [api, localCopy, supported, userId],
  );

  useEffect(() => {
    function refresh() {
      void synchronize(false);
    }
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 60_000);
    return () => {
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [synchronize]);

  async function removeCopy() {
    try {
      await clearOfflineCopy();
      setCopy(undefined);
      setError("");
    } catch (caught) {
      setError(message(caught));
    }
  }

  if (!visible) return null;
  const saved = localCopy ?? copy;
  return (
    <section
      role="tabpanel"
      id="offline-panel"
      aria-labelledby="offline-tab"
      className="catalog-panel settings-offline-panel offline-options"
    >
      <Typography component="h2" variant="h6">
        Catálogo sin conexión
      </Typography>
      <Typography color="text.secondary">
        Descarga los datos de las secciones a las que tienes acceso. Usa un
        dispositivo de confianza. La copia permite consultas.
      </Typography>
      {saved && (
        <Typography role="status" variant="body2">
          Última sincronización {formatSyncTime(saved.syncedAt)}
        </Typography>
      )}
      {saved?.adminSyncedAt && (
        <Typography variant="body2">
          Configuración sincronizada {formatSyncTime(saved.adminSyncedAt)}
        </Typography>
      )}
      {localCopy ? (
        <Alert severity="info">
          Conéctate al servidor para sincronizar la copia.
        </Alert>
      ) : supported ? (
        <div className="offline-actions">
          <Button
            variant="contained"
            disabled={progress !== null}
            onClick={() => void synchronize(true)}
          >
            {copy ? "Sincronizar ahora" : "Descargar catálogo"}
          </Button>
          {copy && (
            <Button onClick={() => onUseCopy(copy)}>
              Usar copia en esta ruta
            </Button>
          )}
          {copy && (
            <Button
              disabled={progress !== null}
              onClick={() => void removeCopy()}
            >
              Quitar copia
            </Button>
          )}
        </div>
      ) : (
        <Alert severity="info">
          Abre el catálogo por HTTPS en un navegador compatible para
          descargarlo.
        </Alert>
      )}
      {progress !== null && (
        <>
          <LinearProgress aria-label="Sincronizando catálogo" />
          <Typography role="status" variant="body2">
            {progress
              ? `${progress} registros procesados`
              : "Preparando catálogo…"}
          </Typography>
        </>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </section>
  );
}
