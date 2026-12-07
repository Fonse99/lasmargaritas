"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import FlashlightOffRounded from "@mui/icons-material/FlashlightOffRounded";
import FlashlightOnRounded from "@mui/icons-material/FlashlightOnRounded";
import type { BarcodeFormat, DetectedBarcode } from "barcode-detector/ponyfill";

const formats: BarcodeFormat[] = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "qr_code",
];
const cameraErrors: Record<string, string> = {
  NotAllowedError:
    "Permite el acceso a la cámara en tu navegador y vuelve a intentar.",
  NotFoundError: "No se encontró una cámara disponible.",
  NotReadableError:
    "La cámara está ocupada. Cierra la aplicación que la está usando y vuelve a intentar.",
};
const cameraStatus = {
  opening: "Abriendo la cámara…",
  scanning: "Buscando un código en la cámara…",
  waiting:
    "Aún no se ha leído un código. Prueba a cambiar la distancia o la luz.",
};

type TorchState = Readonly<{ on: boolean; updating: boolean; failed: boolean }>;
type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };

type ProductScannerCameraProps = Readonly<{
  fullScreen: boolean;
  onRead: (codes: readonly DetectedBarcode[]) => void;
  onError: (message: string) => void;
}>;

function centeredCodes(
  codes: DetectedBarcode[],
  video: HTMLVideoElement,
  frame: HTMLElement | null,
) {
  if (!frame || !codes.length) return codes;

  const viewport = video.getBoundingClientRect();
  const guide = frame.getBoundingClientRect();
  // Translate original video coordinates to the preview cropped by object-fit: cover.
  const scale = Math.max(
    viewport.width / video.videoWidth,
    viewport.height / video.videoHeight,
  );
  const left = viewport.left + (viewport.width - video.videoWidth * scale) / 2;
  const top = viewport.top + (viewport.height - video.videoHeight * scale) / 2;

  return codes.filter(({ boundingBox }) => {
    const x = left + (boundingBox.x + boundingBox.width / 2) * scale;
    const y = top + (boundingBox.y + boundingBox.height / 2) * scale;
    return (
      x >= guide.left && x <= guide.right && y >= guide.top && y <= guide.bottom
    );
  });
}

export function ProductScannerCamera({
  fullScreen,
  onRead,
  onError,
}: ProductScannerCameraProps) {
  const preview = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<keyof typeof cameraStatus>("opening");
  const [torch, setTorch] = useState<TorchState | null>(null);
  const reportCodes = useEffectEvent(onRead);
  const reportError = useEffectEvent(onError);

  async function toggleTorch() {
    const stream = preview.current?.srcObject;
    if (!torch || torch.updating || !(stream instanceof MediaStream)) return;
    const [track] = stream.getVideoTracks();
    if (track?.readyState !== "live") return;

    const requested = !torch.on;
    const lighting: MediaTrackConstraintSet & { torch: boolean } = {
      torch: requested,
    };
    setTorch({ ...torch, updating: true, failed: false });
    try {
      await track.applyConstraints({
        ...track.getConstraints(),
        advanced: [lighting],
      });
      if (track.readyState === "live") {
        const on = track.getSettings().torch ?? requested;
        setTorch({ on, updating: false, failed: on !== requested });
      }
    } catch {
      if (track.readyState === "live")
        setTorch({ ...torch, updating: false, failed: true });
    }
  }

  useEffect(() => {
    const video = preview.current;
    if (!video) return;

    const controller = new AbortController();
    const { signal } = controller;
    let stream: MediaStream | undefined;
    let frameTimer: number | undefined;
    let startupTimer: number | undefined;
    let hintTimer: number | undefined;

    function stop() {
      controller.abort();
      window.clearTimeout(frameTimer);
      window.clearTimeout(startupTimer);
      window.clearTimeout(hintTimer);
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (video && video.srcObject === stream) video.srcObject = null;
    }

    function fail(message: string) {
      if (signal.aborted) return;
      stop();
      reportError(message);
    }

    async function start(camera: HTMLVideoElement) {
      try {
        const captured = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (signal.aborted) {
          for (const track of captured.getTracks()) track.stop();
          return;
        }
        stream = captured;
        for (const track of stream.getVideoTracks()) {
          track.addEventListener(
            "ended",
            () => fail("La cámara se desconectó."),
            {
              signal,
            },
          );
        }
        camera.srcObject = stream;
        startupTimer = window.setTimeout(
          () => fail("La cámara no envió imagen."),
          8000,
        );
        await camera.play();
        window.clearTimeout(startupTimer);
        if (signal.aborted) return;
        const [track] = stream.getVideoTracks();
        const capabilities: TorchCapabilities | undefined =
          track?.getCapabilities?.();
        if (track && capabilities?.torch === true) {
          setTorch({
            on: track.getSettings().torch ?? false,
            updating: false,
            failed: false,
          });
        }
      } catch (error) {
        fail(
          (error instanceof DOMException && cameraErrors[error.name]) ||
            "No se pudo abrir la cámara.",
        );
        return;
      }

      try {
        if (signal.aborted) return;
        const { BarcodeDetector, prepareZXingModule } =
          await import("barcode-detector/ponyfill");
        if (signal.aborted) return;
        prepareZXingModule({
          overrides: { locateFile: (file) => `/scanner/${file}` },
        });
        const detector = new BarcodeDetector({ formats });
        setStatus("scanning");
        hintTimer = window.setTimeout(() => setStatus("waiting"), 8000);

        async function readFrame() {
          if (signal.aborted) return;
          if (
            camera.readyState >= camera.HAVE_CURRENT_DATA &&
            camera.videoWidth
          ) {
            try {
              const detected = await detector.detect(camera);
              const codes = centeredCodes(detected, camera, frame.current);
              if (!signal.aborted && codes.length) reportCodes(codes);
            } catch (error) {
              // The webcam can lose its current frame between the check and the read.
              if (!(
                error instanceof DOMException &&
                error.name === "InvalidStateError"
              )) {
                fail("No se pudo leer el video de la cámara.");
              }
            }
          }
          if (!signal.aborted)
            frameTimer = window.setTimeout(() => void readFrame(), 150);
        }

        void readFrame();
      } catch {
        fail("No se pudo cargar el lector de códigos. Vuelve a intentar.");
      }
    }

    void start(video);
    return stop;
  }, []);

  return (
    <>
      <Box
        component="video"
        ref={preview}
        autoPlay
        muted
        playsInline
        aria-hidden="true"
        sx={{
          width: "100%",
          display: "block",
          bgcolor: "common.black",
          ...(fullScreen
            ? {
                position: "absolute",
                inset: 0,
                height: "100%",
                objectFit: "cover",
              }
            : {
                maxHeight: "50vh",
                aspectRatio: "16 / 9",
                objectFit: "contain",
                borderRadius: 1,
              }),
        }}
      />
      {fullScreen && (
        <Box
          ref={frame}
          aria-hidden="true"
          sx={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: "min(82vw, 65dvh, 420px)",
            aspectRatio: "4 / 3",
            border: "2px solid rgba(255, 255, 255, .95)",
            borderRadius: 2,
            boxShadow: "0 0 0 100vmax rgba(0, 0, 0, .34)",
            pointerEvents: "none",
          }}
        />
      )}
      {fullScreen && torch && (
        <IconButton
          className="scanner-control"
          aria-label="Flash de la cámara"
          aria-pressed={torch.on}
          disabled={torch.updating}
          onClick={() => void toggleTorch()}
          sx={{ right: "max(16px, env(safe-area-inset-right))" }}
        >
          {torch.on ? <FlashlightOnRounded /> : <FlashlightOffRounded />}
        </IconButton>
      )}
      <Typography
        role="status"
        variant="body2"
        className={
          fullScreen && status === "scanning" && !torch?.failed
            ? "sr-only"
            : undefined
        }
        sx={
          fullScreen
            ? {
                position: "absolute",
                bottom: "calc(20px + env(safe-area-inset-bottom))",
                alignSelf: "center",
                textAlign: "center",
                maxWidth: "85%",
                px: 2,
                py: 1,
                bgcolor: "rgba(0, 0, 0, .72)",
                borderRadius: 2,
              }
            : { mt: 1 }
        }
      >
        {torch?.failed ? "No se pudo cambiar el flash." : cameraStatus[status]}
      </Typography>
    </>
  );
}
