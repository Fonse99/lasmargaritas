"use client";

import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined";

const filename = "plantilla-productos.xlsx";
const mimeType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function templateBytes() {
  const demoTemplate = process.env.NEXT_PUBLIC_CATALOG_TEMPLATE;
  if (demoTemplate) {
    return Uint8Array.from(atob(demoTemplate), (character) =>
      character.charCodeAt(0),
    );
  }
  const response = await fetch(`/${filename}`);
  if (!response.ok) throw new Error("Template download failed");
  return new Uint8Array(await response.arrayBuffer());
}

export function TemplateDownload() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function download() {
    setLoading(true);
    setError(false);
    try {
      const bytes = await templateBytes();
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
        throw new Error("Invalid workbook");
      const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="template-download">
      <Button
        variant="outlined"
        startIcon={<FileDownloadOutlined />}
        onClick={() => void download()}
        disabled={loading}
      >
        {loading ? "Preparando archivo…" : "Descargar plantilla"}
      </Button>
      {error && (
        <Alert severity="error">
          No se pudo descargar el archivo. Vuelve a intentarlo.
        </Alert>
      )}
    </div>
  );
}
