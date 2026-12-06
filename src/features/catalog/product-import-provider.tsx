"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import FileUploadOutlined from "@mui/icons-material/FileUploadOutlined";
import { ImportDialog } from "@/features/catalog/import-dialog";
import { useProductImport } from "@/features/catalog/use-product-import";
import type { Api } from "@/shared/client";

const ImportContext = createContext({ open: () => {}, revision: 0 });

export function useImportControls() {
  return useContext(ImportContext);
}

type ProviderProps = Readonly<{
  api: Api;
  userId: string;
  enabled: boolean;
  children: ReactNode;
}>;

export function ProductImportProvider({
  api,
  userId,
  enabled,
  children,
}: ProviderProps) {
  const flow = useProductImport(api, userId, enabled);
  const { active, completed, error, job, visible } = flow;
  const showProgress =
    enabled && !visible && (active || completed || Boolean(error));
  return (
    <ImportContext.Provider
      value={{ open: flow.open, revision: flow.revision }}
    >
      {children}
      {enabled && (visible || active || completed || Boolean(error)) && (
        <ImportDialog api={api} flow={flow} />
      )}
      {showProgress && (
        <Paper
          component="aside"
          className="import-status"
          elevation={4}
          aria-label="Estado de la importación"
        >
          <FileUploadOutlined color="primary" />
          <div className="import-status-copy" role="status">
            <Typography variant="subtitle2">
              {error
                ? "Importación en pausa"
                : completed
                  ? "Importación finalizada"
                  : "Importando productos"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {completed && job
                ? `${job.imported} exitosos · ${job.failed} fallidos`
                : job
                  ? `${job.processed} de ${job.total} procesados`
                  : error
                    ? "Abre el diálogo para revisar."
                    : "Preparando archivo…"}
            </Typography>
            {active && !error && (
              <LinearProgress
                aria-label="Progreso de importación"
                variant={job ? "determinate" : "indeterminate"}
                value={job ? (job.processed * 100) / job.total : 0}
              />
            )}
          </div>
          <Button onClick={flow.open}>
            {completed ? "Ver resultados" : error ? "Revisar" : "Ver progreso"}
          </Button>
        </Paper>
      )}
    </ImportContext.Provider>
  );
}
