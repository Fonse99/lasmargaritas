"use client";

import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import type { Api } from "@/shared/client";
import { Pager } from "@/shared/pager";
import type { CursorPage } from "@/shared/paging";
import { importWorkbookPath } from "@/shared/product-import";
import type { ImportFailure } from "@/shared/product-import";
import { useCursor } from "@/shared/use-cursor";
import { useList } from "@/shared/use-list";

export function ImportFailures({ api, jobId }: { api: Api; jobId: string }) {
  const cursor = useCursor();
  const { data, loading, error } = useList<CursorPage<ImportFailure>>(
    api,
    `${importWorkbookPath}/${jobId}/errors?${cursor.params}`,
    cursor.revision,
  );
  return (
    <section aria-labelledby="import-failures-title">
      <Typography
        id="import-failures-title"
        component="h3"
        variant="h6"
        sx={{ fontSize: 16, mt: 2, mb: 1 }}
      >
        Filas fallidas
      </Typography>
      {loading && <LinearProgress aria-label="Cargando filas fallidas" />}
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={cursor.restart}>Reintentar</Button>}
        >
          {error}
        </Alert>
      )}
      {data && (
        <div className="import-error-table">
          <table
            className="product-table"
            aria-label="Detalle de filas fallidas"
          >
            <thead>
              <tr>
                <th>Fila</th>
                <th>Producto</th>
                <th>SKU</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.row}>
                  <td>{item.row}</td>
                  <td>{item.name || "—"}</td>
                  <td>{item.sku || "—"}</td>
                  <td>{item.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager
        cursor={cursor}
        next={data?.nextCursor ?? null}
        loading={loading}
        label="Paginación de filas fallidas"
      />
    </section>
  );
}
