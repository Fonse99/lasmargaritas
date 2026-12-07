"use client";

import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import { Pager } from "@/shared/pager";
import { useCursor } from "@/shared/use-cursor";
import { useList } from "@/shared/use-list";
import { measurementUnits, unitLabels } from "@/shared/units";
import type { Api } from "@/shared/client";
import type { AuditEntry } from "@/shared/models";

type AuditViewProps = Readonly<{ api: Api }>;
type AuditPage = Readonly<{
  entries: readonly AuditEntry[];
  nextCursor: string | null;
}>;
const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Managua",
});
const actionLabels: Record<string, string> = {
  INITIALIZE: "Inicialización",
  CREATE: "Creación",
  UPDATE: "Edición",
  DELETE: "Eliminación",
  IMPORT: "Importación",
};
const fieldLabels: Record<string, string> = {
  username: "Usuario",
  displayName: "Nombre visible",
  role: "Rol",
  active: "Activa",
  version: "Versión",
  permissions: "Permisos",
  passwordChanged: "Contraseña establecida o cambiada",
  sku: "SKU",
  name: "Nombre",
  category: "Categoría",
  description: "Descripción",
  price: "Precio en córdobas",
  stock: "Existencias",
  unit: "Unidad de medida",
  read: "Lectura",
  write: "Escritura",
  delete: "Eliminación",
};

function display(value: unknown): string {
  if (value === null) return "Sin control";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (value === "admin") return "Administración";
  if (value === "staff") return "Personal de tienda";
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(([key, item]) => `${fieldLabels[key] ?? key}: ${display(item)}`)
      .join(", ");
  }
  return value === "" ? "—" : String(value);
}

function Snapshot({ data }: Readonly<{ data: AuditEntry["before"] }>) {
  if (!data) return <span>—</span>;
  return (
    <dl>
      {Object.entries(data)
        .filter(([key]) => key in fieldLabels)
        .map(([key, value]) => (
          <div key={key}>
            <dt>{fieldLabels[key]}</dt>
            <dd>
              {key === "unit"
                ? unitLabels[
                    measurementUnits.find((unit) => unit === value) ?? "unit"
                  ]
                : display(value)}
            </dd>
          </div>
        ))}
    </dl>
  );
}

function ImportAudit({ entry }: Readonly<{ entry: AuditEntry }>) {
  const { fileName, imported, failed, historical } = entry.after ?? {};
  return (
    <article className="audit-item audit-import">
      <strong>
        {typeof fileName === "string" ? fileName : "Importación de Excel"}
      </strong>
      <span className="audit-import-meta">
        {entry.actor} ·{" "}
        {historical === true
          ? "Fecha original no disponible"
          : dateFormat.format(new Date(entry.occurredAt))}
      </span>
      <p>
        {display(imported)} {imported === 1 ? "exitoso" : "exitosos"} ·{" "}
        {display(failed)} {failed === 1 ? "fallido" : "fallidos"}
      </p>
    </article>
  );
}

export function AuditView({ api }: AuditViewProps) {
  const cursor = useCursor();
  const {
    data: result,
    loading,
    error,
  } = useList<AuditPage>(api, `/audit?${cursor.params}`, cursor.revision);

  return (
    <section className="catalog-panel settings-panel">
      <div className="catalog-heading">
        <div>
          <Typography variant="h3" component="h2" sx={{ fontSize: 24 }}>
            Bitácora de cambios
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Fecha y hora de Nicaragua (UTC−6)
          </Typography>
        </div>
      </div>
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={cursor.restart}>Reintentar</Button>}
        >
          {error}
        </Alert>
      )}
      {loading && <LinearProgress aria-label="Cargando bitácora" />}
      {result?.entries.length === 0 && (
        <div className="empty-state">Aún no se han registrado cambios.</div>
      )}
      {result?.entries.map((entry) =>
        entry.entity === "product_import" ? (
          <ImportAudit key={entry.id} entry={entry} />
        ) : (
          <details className="audit-item" key={entry.id}>
            <summary>
              <strong>
                {actionLabels[entry.action] ?? entry.action} ·{" "}
                {entry.entity === "product" ? "Producto" : "Usuario"}
              </strong>
              <span>
                {entry.actor} · {dateFormat.format(new Date(entry.occurredAt))}
              </span>
            </summary>
            <div className="audit-snapshots">
              <div>
                <strong>Antes</strong>
                <Snapshot data={entry.before} />
              </div>
              <div>
                <strong>Después</strong>
                <Snapshot data={entry.after} />
              </div>
            </div>
          </details>
        ),
      )}
      <Pager
        cursor={cursor}
        next={result?.nextCursor ?? null}
        loading={loading}
        label="Paginación de bitácora"
      />
    </section>
  );
}
