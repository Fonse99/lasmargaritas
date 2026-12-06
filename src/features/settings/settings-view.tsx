"use client";

import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import AddRounded from "@mui/icons-material/AddRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import { AccountDialog } from "@/features/settings/account-dialog";
import { AuditView } from "@/features/settings/audit-view";
import { Pager } from "@/shared/pager";
import { useCursor } from "@/shared/use-cursor";
import { useList } from "@/shared/use-list";
import type { Api } from "@/shared/client";
import type { User } from "@/shared/models";
import { version } from "../../../package.json";

export type SettingsTab = "users" | "audit" | "offline";
type SettingsViewProps = Readonly<{
  api: Api;
  readOnly: boolean;
  isAdmin: boolean;
  hasOfflineSettings: boolean;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
}>;

function UsersView({
  api,
  readOnly,
}: Pick<SettingsViewProps, "api" | "readOnly">) {
  const [selected, setSelected] = useState<User | null | undefined>();
  const cursor = useCursor();
  const { data, loading, error } = useList<{
    users: readonly User[];
    nextCursor: string | null;
  }>(api, `/users?${cursor.params}`, cursor.revision);

  function refresh() {
    setSelected(undefined);
    cursor.restart();
  }

  return (
    <section className="catalog-panel settings-panel">
      <div className="catalog-heading">
        <div>
          <Typography variant="h3" component="h2" sx={{ fontSize: 24 }}>
            Usuarios
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Administra el acceso del personal al catálogo.
          </Typography>
        </div>
        {!readOnly && (
          <Button
            className="add-user-button"
            aria-label="Agregar usuario"
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => setSelected(null)}
          >
            Agregar
          </Button>
        )}
      </div>
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={refresh}>Reintentar</Button>}
        >
          {error}
        </Alert>
      )}
      {loading && <LinearProgress aria-label="Cargando usuarios" />}
      {data?.users.map((user) => (
        <div className="account-row" key={user.id}>
          <div>
            <strong>{user.displayName}</strong>
            <small>
              @{user.username} · {user.active ? "Activa" : "Inactiva"}
            </small>
          </div>
          <div className="account-permissions">
            {user.role === "admin" && (
              <Chip size="small" label="Administrador" />
            )}
            {user.role === "staff" && user.permissions.read && (
              <Chip size="small" label="Lectura" />
            )}
            {user.role === "staff" && user.permissions.write && (
              <Chip size="small" label="Escritura" />
            )}
            {user.role === "staff" && user.permissions.delete && (
              <Chip size="small" label="Eliminación" />
            )}
            {user.role === "staff" && !user.permissions.read && (
              <Chip size="small" label="Sin permisos" />
            )}
          </div>
          {!readOnly && (
            <Button
              startIcon={<EditOutlined />}
              aria-label={`Editar usuario ${user.username}`}
              onClick={() => setSelected(user)}
            >
              Editar
            </Button>
          )}
        </div>
      ))}
      {data?.users.length === 0 && (
        <div className="empty-state">
          No hay usuarios en este tramo del listado.
        </div>
      )}
      <Pager
        cursor={cursor}
        next={data?.nextCursor ?? null}
        loading={loading}
        label="Paginación de usuarios"
      />
      {selected !== undefined && (
        <AccountDialog
          api={api}
          user={selected}
          onClose={() => setSelected(undefined)}
          onSaved={refresh}
        />
      )}
    </section>
  );
}

export function SettingsView({
  api,
  readOnly,
  isAdmin,
  hasOfflineSettings,
  tab,
  onTabChange,
}: SettingsViewProps) {
  return (
    <>
      <div className="settings-heading">
        <Typography variant="h1" component="h1">
          Configuración
        </Typography>
        <Typography variant="caption" color="text.secondary">
          v{version}
        </Typography>
      </div>
      <Tabs
        value={tab}
        onChange={(_, value: SettingsTab) => onTabChange(value)}
        aria-label="Configuración"
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{ mb: 2 }}
      >
        {isAdmin && (
          <Tab
            id="users-tab"
            aria-controls="users-panel"
            value="users"
            label="Usuarios"
          />
        )}
        {isAdmin && (
          <Tab
            id="audit-tab"
            aria-controls="audit-panel"
            value="audit"
            label="Bitácora"
          />
        )}
        {hasOfflineSettings && (
          <Tab
            id="offline-tab"
            aria-controls="offline-panel"
            value="offline"
            label="Catálogo sin conexión"
          />
        )}
      </Tabs>
      {tab !== "offline" && (
        <div role="tabpanel" id={`${tab}-panel`} aria-labelledby={`${tab}-tab`}>
          {tab === "users" ? (
            <UsersView api={api} readOnly={readOnly} />
          ) : (
            <AuditView api={api} />
          )}
        </div>
      )}
    </>
  );
}
