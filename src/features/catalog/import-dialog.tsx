"use client";

import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import { ImportFailures } from "@/features/catalog/import-failures";
import { TemplateDownload } from "@/features/catalog/template-download";
import type { useProductImport } from "@/features/catalog/use-product-import";
import type { Api } from "@/shared/client";
import { maxExcelBytes } from "@/shared/import-rows";

type ImportDialogProps = Readonly<{
  api: Api;
  flow: ReturnType<typeof useProductImport>;
}>;

export function ImportDialog({ api, flow }: ImportDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [selectionError, setSelectionError] = useState("");
  const { active, completed, error, job, uploading } = flow;

  function select(next: File | null) {
    flow.retry();
    setSelectionError("");
    if (
      next &&
      (!next.name.toLowerCase().endsWith(".xlsx") || next.size > maxExcelBytes)
    ) {
      setFile(null);
      setSelectionError("Selecciona un archivo .xlsx de hasta 2 MB.");
      return;
    }
    setFile(next);
  }

  return (
    <Dialog
      open={flow.visible}
      fullWidth
      maxWidth={completed ? "md" : "sm"}
      onClose={flow.close}
      aria-labelledby="excel-title"
    >
      <DialogTitle id="excel-title">
        {completed
          ? "Resultado de la importación"
          : "Importar productos desde Excel"}
      </DialogTitle>
      <DialogContent dividers>
        {completed && job ? (
          <>
            <div className="import-counts" role="status">
              <div>
                <strong>{job.imported}</strong>
                <span>Registros exitosos</span>
              </div>
              <div>
                <strong>{job.failed}</strong>
                <span>Registros fallidos</span>
              </div>
            </div>
            {job.total === 0 && (
              <Alert severity="info" sx={{ mt: 2 }}>
                El archivo no tenía filas con datos.
              </Alert>
            )}
            {job.failed > 0 && <ImportFailures api={api} jobId={job.id} />}
          </>
        ) : active ? (
          <div className="import-running">
            <Typography>
              {job
                ? `${job.processed} de ${job.total} registros procesados`
                : "Preparando el archivo…"}
            </Typography>
            {!error && (
              <LinearProgress
                aria-label="Progreso de importación"
                variant={job ? "determinate" : "indeterminate"}
                value={job ? (job.processed * 100) / job.total : 0}
              />
            )}
            <Typography variant="body2" color="text.secondary">
              Puedes minimizar el diálogo y seguir usando el catálogo.
            </Typography>
          </div>
        ) : (
          <>
            <div className="import-template">
              <span className="metric-icon blue">
                <DescriptionOutlined />
              </span>
              <div>
                <Typography component="p" sx={{ fontWeight: 750 }}>
                  Plantilla de productos
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Completa los datos en la hoja Productos. Usa GENERAR cuando
                  necesites un SKU automático. La hoja Guía de uso explica cómo
                  llenar e importar la plantilla.
                </Typography>
                <div className="import-links">
                  <TemplateDownload />
                </div>
              </div>
            </div>
            <label className="file-label">
              <CloudUploadOutlined />
              <strong>{file?.name ?? "Seleccionar archivo .xlsx"}</strong>
              <small>Hasta 1.000 productos y 2 MB por archivo</small>
              <input
                aria-label="Archivo Excel"
                type="file"
                accept=".xlsx"
                onChange={(event) => select(event.target.files?.[0] ?? null)}
              />
            </label>
          </>
        )}
        {(selectionError || error) && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {selectionError || error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={flow.close}>
          {completed ? "Cerrar" : active ? "Minimizar" : "Cancelar"}
        </Button>
        {active && error && !uploading && (
          <Button variant="contained" onClick={flow.retry}>
            Reanudar importación
          </Button>
        )}
        {!active && !completed && (
          <Button
            variant="contained"
            onClick={() => {
              if (file) void flow.start(file);
            }}
            disabled={!file}
          >
            Importar productos
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
