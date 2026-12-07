"use client";

import { useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import CloseRounded from "@mui/icons-material/CloseRounded";
import type { DetectedBarcode } from "barcode-detector/ponyfill";
import { ProductScannerCamera } from "@/features/catalog/product-scanner-camera";
import {
  resolveScannedSku,
  scannedSkus,
} from "@/features/catalog/scan-product-code";
import type { Api } from "@/shared/client";

type ProductScannerDialogProps = Readonly<{
  api: Api;
  onDetected: () => void;
  onRead: (sku: string) => void;
  onClose: () => void;
}>;

export function ProductScannerDialog({
  api,
  onDetected,
  onRead,
  onClose,
}: ProductScannerDialogProps) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reading, setReading] = useState("");
  const lookup = useRef<AbortController | null>(null);
  const fullScreen = useMediaQuery(
    "(max-width: 575px), (pointer: coarse) and (max-width: 960px)",
  );
  const unavailable = !window.isSecureContext
    ? "Para usar la cámara, abre la aplicación por HTTPS o desde localhost."
    : !navigator.mediaDevices?.getUserMedia
      ? "Este navegador no permite usar la cámara para escanear."
      : "";
  const cameraOpen = !reading && !unavailable && !error;

  useEffect(() => () => lookup.current?.abort(), []);

  function close() {
    lookup.current?.abort();
    onClose();
  }

  function retry() {
    setError("");
    setNotice("");
  }

  async function read(codes: readonly DetectedBarcode[]) {
    if (lookup.current || !codes.length) return;
    const matches = new Map<string, string[]>();
    for (const code of codes) {
      const candidates = scannedSkus(code);
      const [sku] = candidates;
      if (sku) matches.set(sku, candidates);
    }
    const [match] = matches;
    if (matches.size !== 1 || !match) {
      setNotice(
        matches.size > 1
          ? "Apunta la cámara a un solo código."
          : "El código leído no tiene un formato de SKU válido.",
      );
      return;
    }

    const [sku, candidates] = match;
    const request = new AbortController();
    lookup.current = request;
    setReading(sku);
    onDetected();
    let value = sku;
    try {
      value = await resolveScannedSku(
        api,
        candidates,
        AbortSignal.any([request.signal, AbortSignal.timeout(3000)]),
        sku,
      );
    } catch {
      // The search input keeps the scan and can retry through the catalog.
    }
    if (!request.signal.aborted) onRead(value);
  }

  return (
    <Dialog
      open
      onClose={close}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="sm"
      aria-labelledby="product-scanner-title"
      aria-describedby="product-scanner-help"
      slotProps={{
        paper: fullScreen
          ? {
              sx: {
                bgcolor: "common.black",
                color: "common.white",
                borderRadius: 0,
                overflow: "hidden",
                "& .scanner-control": {
                  position: "absolute",
                  top: "max(16px, env(safe-area-inset-top))",
                  width: 48,
                  height: 48,
                  zIndex: 1,
                  color: "common.white",
                  bgcolor: "rgba(0, 0, 0, .62)",
                  "&:hover, &.Mui-focusVisible, &[aria-pressed='true']": {
                    bgcolor: "rgba(0, 0, 0, .88)",
                  },
                  "&.Mui-focusVisible": { outline: "2px solid white" },
                  "&.Mui-disabled": { color: "rgba(255, 255, 255, .6)" },
                },
              },
            }
          : {},
      }}
    >
      <DialogTitle
        id="product-scanner-title"
        className={fullScreen ? "sr-only" : undefined}
      >
        Escanear código
      </DialogTitle>
      {fullScreen && (
        <IconButton
          className="scanner-control"
          autoFocus
          aria-label="Cerrar escáner"
          onClick={close}
          sx={{ left: "max(16px, env(safe-area-inset-left))" }}
        >
          <CloseRounded />
        </IconButton>
      )}
      <DialogContent
        dividers={!fullScreen}
        sx={
          fullScreen
            ? {
                position: "relative",
                display: "flex",
                flexDirection: "column",
                ...(cameraOpen
                  ? { p: 0, overflow: "hidden" }
                  : { justifyContent: "center", gap: 2 }),
              }
            : undefined
        }
      >
        <Typography
          id="product-scanner-help"
          className={fullScreen ? "sr-only" : undefined}
          sx={fullScreen ? undefined : { mb: 2 }}
        >
          Centra toda la etiqueta en la cámara y mantenla quieta, con buena luz.
          También puedes escribir el código en el buscador.
        </Typography>
        {reading ? (
          <>
            <Typography role="status" sx={{ mb: 1 }}>
              Código leído: {reading}
            </Typography>
            <LinearProgress aria-label="Buscando el código leído" />
          </>
        ) : unavailable || error ? (
          <>
            <Alert severity="warning">{unavailable || error}</Alert>
            {fullScreen && error && !unavailable && (
              <Button
                variant="contained"
                onClick={retry}
                sx={{ alignSelf: "center" }}
              >
                Reintentar
              </Button>
            )}
          </>
        ) : (
          <>
            <ProductScannerCamera
              fullScreen={fullScreen}
              onRead={(codes) => void read(codes)}
              onError={setError}
            />
            {notice && (
              <Alert
                severity="info"
                sx={
                  fullScreen
                    ? {
                        position: "absolute",
                        left: "max(16px, env(safe-area-inset-left))",
                        right: "max(16px, env(safe-area-inset-right))",
                        bottom: "calc(62px + env(safe-area-inset-bottom))",
                      }
                    : { mt: 2 }
                }
              >
                {notice}
              </Alert>
            )}
          </>
        )}
      </DialogContent>
      {!fullScreen && (
        <DialogActions>
          <Button onClick={close}>Cerrar</Button>
          {error && !unavailable && (
            <Button variant="contained" onClick={retry}>
              Reintentar
            </Button>
          )}
        </DialogActions>
      )}
    </Dialog>
  );
}
