"use client";

import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Typography from "@mui/material/Typography";
import type { InstallEvent } from "@/features/offline/use-installation";

type Props = Readonly<{
  open: boolean;
  prompt: InstallEvent | null;
  onClose: () => void;
}>;

export function InstallDialog({ open, prompt, onClose }: Props) {
  const [attempted, setAttempted] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const standalone =
    typeof window !== "undefined" &&
    (window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));

  async function install() {
    if (!prompt) return;
    setAttempted(prompt);
    try {
      const { outcome } = await prompt.prompt();
      setInstalled(outcome === "accepted");
    } catch {
      setInstalled(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="install-title"
    >
      <DialogTitle id="install-title">Instalar Las Margaritas</DialogTitle>
      <DialogContent dividers className="offline-options">
        <Box
          component="img"
          src="/brand/logo-horizontal-color.svg"
          alt=""
          width={184}
          height={44}
        />
        {standalone || installed ? (
          <Alert severity="success">
            Las Margaritas ya está instalada en este dispositivo.
          </Alert>
        ) : (
          <>
            {prompt && prompt !== attempted && (
              <Button variant="contained" onClick={() => void install()}>
                Instalar ahora
              </Button>
            )}
            <Typography>
              Si estás en una vista previa o dentro de otra aplicación, abre el
              catálogo directamente en Safari, Chrome o Edge.
            </Typography>
            <Button href="/" target="_blank" rel="noopener noreferrer">
              Abrir en una pestaña
            </Button>
            <Typography variant="body2">
              <strong>iPhone o iPad.</strong> En Safari, abre Compartir, elige
              Agregar a inicio y confirma.
            </Typography>
            <Typography variant="body2">
              <strong>Android.</strong> En Chrome, abre el menú y elige Instalar
              aplicación o Agregar a pantalla principal.
            </Typography>
            <Typography variant="body2">
              <strong>Computadora.</strong> En Chrome o Edge, usa el ícono de
              instalación de la barra de direcciones o busca la opción en el
              menú.
            </Typography>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
