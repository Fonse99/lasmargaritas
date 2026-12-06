"use client";

import { useState, useSyncExternalStore } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Avatar from "@mui/material/Avatar";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import InstallMobileOutlined from "@mui/icons-material/InstallMobileOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import MenuRounded from "@mui/icons-material/MenuRounded";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import { ProductImportProvider } from "@/features/catalog/product-import-provider";
import { CatalogView } from "@/features/catalog/catalog-view";
import { OfflineSettings } from "@/features/offline/offline-settings";
import { useInstallation } from "@/features/offline/use-installation";
import { InstallDialog } from "@/features/offline/install-dialog";
import { formatSyncTime } from "@/features/offline/format-sync-time";
import { useCatalogConnection } from "@/features/offline/use-catalog-connection";
import { canDownloadCatalog } from "@/features/offline/offline-sync";
import { SettingsView } from "@/features/settings/settings-view";
import type { SettingsTab } from "@/features/settings/settings-view";
import { request } from "@/shared/client";
import type { Api } from "@/shared/client";
import type { User } from "@/shared/models";
import { SignIn } from "@/shared/sign-in";

type Section = "products" | "settings";
const sectionNames: Record<Section, string> = {
  products: "Productos",
  settings: "Configuración",
};

function subscribeToSection(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function currentRoute() {
  return window.location.hash;
}
function initialRoute() {
  return "";
}
type WorkspaceProps = Readonly<{ api?: Api; demo?: boolean }>;
type NavigationProps = Readonly<{
  user: User;
  section: Section;
  onNavigate: (section: Section) => void;
  onLogout: () => void;
  onInstall?: () => void;
}>;

function Navigation({
  user,
  section,
  onNavigate,
  onLogout,
  onInstall,
}: NavigationProps) {
  return (
    <div className="navigation">
      <div className="brand">
        <Box
          component="img"
          src="/brand/logo-horizontal-blanco.svg"
          alt="Las Margaritas"
          width={2000}
          height={480}
        />
        <small>Tienda de abarrotes</small>
      </div>
      <nav aria-label="Navegación principal">
        <Button
          aria-current={section === "products" ? "page" : undefined}
          startIcon={<Inventory2Outlined />}
          onClick={() => onNavigate("products")}
        >
          Productos
        </Button>
        {canDownloadCatalog(user) && (
          <Button
            aria-current={section === "settings" ? "page" : undefined}
            startIcon={<SettingsOutlined />}
            onClick={() => onNavigate("settings")}
          >
            Configuración
          </Button>
        )}
        {onInstall && (
          <Button startIcon={<InstallMobileOutlined />} onClick={onInstall}>
            Instalar aplicación
          </Button>
        )}
      </nav>
      <div className="navigation-account">
        <Avatar
          sx={{
            bgcolor: "#dce9cb",
            color: "#14243f",
            width: 34,
            height: 34,
            fontSize: 14,
            fontWeight: 800,
          }}
        >
          {user.displayName.slice(0, 1).toUpperCase()}
        </Avatar>
        <div>
          <strong>{user.displayName}</strong>
          <small>
            {user.role === "admin" ? "Administrador" : "Personal de tienda"}
          </small>
        </div>
        <IconButton
          size="small"
          aria-label="Cerrar sesión"
          onClick={onLogout}
          sx={{ color: "#d9e4f2", ml: "auto" }}
        >
          <LogoutRounded fontSize="small" />
        </IconButton>
      </div>
    </div>
  );
}

export function Workspace({ api = request, demo = false }: WorkspaceProps) {
  const connection = useCatalogConnection(api);
  const { user, copy, error, activeApi } = connection;
  const route = useSyncExternalStore(
    subscribeToSection,
    currentRoute,
    initialRoute,
  );
  const [menu, setMenu] = useState(false);
  const [showInstall, setShowInstall] = useState(false);
  const { prompt, installed } = useInstallation();
  const install = () => {
    setMenu(false);
    setShowInstall(true);
  };
  const installDialog = (
    <InstallDialog
      open={showInstall && !installed}
      onClose={() => setShowInstall(false)}
      prompt={prompt}
    />
  );

  function select(next: Section) {
    window.location.hash = next === "settings" ? "configuracion" : "";
    setMenu(false);
  }

  if (!user) {
    return (
      <>
        {user === null ? (
          <SignIn
            api={api}
            onLogin={connection.login}
            demo={demo}
            {...(!installed && { onInstall: install })}
          />
        ) : (
          <main className="center-page">
            {error ? (
              <Alert
                severity="info"
                action={<Button onClick={connection.retry}>Reintentar</Button>}
              >
                Para entrar sin conexión, primero descarga el catálogo desde
                este dispositivo.
              </Alert>
            ) : (
              <CircularProgress aria-label="Cargando sesión" />
            )}
          </main>
        )}
        {installDialog}
      </>
    );
  }

  const hasOfflineSettings = canDownloadCatalog(user);
  const isAdmin = user.role === "admin";
  const section: Section =
    route.startsWith("#configuracion") && hasOfflineSettings
      ? "settings"
      : "products";
  const tab: SettingsTab =
    route === "#configuracion/sin-conexion" || !isAdmin
      ? "offline"
      : route === "#configuracion/bitacora"
        ? "audit"
        : "users";
  const readOnly = Boolean(copy);
  const loadKey = readOnly ? "offline" : "online";

  const links = (
    <Navigation
      user={user}
      section={section}
      onNavigate={select}
      onLogout={() => {
        void connection.logout().then((done) => {
          if (done) select("products");
        });
      }}
      {...(!installed && { onInstall: install })}
    />
  );
  return (
    <ProductImportProvider
      key={user.id}
      api={api}
      userId={user.id}
      enabled={!readOnly && (user.role === "admin" || user.permissions.write)}
    >
      {installDialog}
      <div className="workspace">
        <aside className="desktop-nav">{links}</aside>
        <Drawer
          open={menu}
          onClose={() => setMenu(false)}
          slotProps={{ paper: { sx: { bgcolor: "#101e35", width: 244 } } }}
        >
          {links}
        </Drawer>
        <div className="workspace-body">
          <header className="topbar">
            <IconButton
              className="mobile-menu"
              aria-label="Abrir menú"
              onClick={() => setMenu(true)}
            >
              <MenuRounded />
            </IconButton>
            <Box
              component="img"
              src="/brand/isotipo-color.svg"
              alt="Las Margaritas"
              width={32}
              height={32}
              className="topbar-brand"
            />
            <div className="breadcrumbs">
              <span>Gestión de tienda</span>
              <ChevronRightRounded sx={{ fontSize: 16 }} />
              <strong>{sectionNames[section]}</strong>
            </div>
            {demo && (
              <span className="demo-label">Demo · Datos de ejemplo</span>
            )}
          </header>
          <main className="workspace-content">
            {copy && (
              <Alert
                severity="info"
                sx={{ mb: 2 }}
                action={
                  <Button onClick={connection.retry}>Comprobar conexión</Button>
                }
              >
                Sin conexión · Solo lectura · Última sincronización{" "}
                {formatSyncTime(
                  section === "settings" &&
                    tab !== "offline" &&
                    copy.adminSyncedAt
                    ? copy.adminSyncedAt
                    : copy.syncedAt,
                )}
              </Alert>
            )}
            {error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}
            {section === "products" && (
              <CatalogView
                key={loadKey}
                api={activeApi}
                user={user}
                readOnly={readOnly}
              />
            )}
            {section === "settings" && (
              <SettingsView
                key={loadKey}
                api={activeApi}
                readOnly={readOnly}
                isAdmin={isAdmin}
                hasOfflineSettings={hasOfflineSettings}
                tab={tab}
                onTabChange={(next) => {
                  const paths = {
                    users: "configuracion",
                    audit: "configuracion/bitacora",
                    offline: "configuracion/sin-conexion",
                  };
                  window.location.hash = paths[next];
                }}
              />
            )}
            {hasOfflineSettings && (
              <OfflineSettings
                key={user.id}
                api={api}
                userId={user.id}
                visible={section === "settings" && tab === "offline"}
                {...(copy && { localCopy: copy })}
                onUseCopy={connection.useCopy}
              />
            )}
            <Typography
              component="footer"
              variant="caption"
              color="text.secondary"
              className="workspace-footer"
            >
              Las Margaritas · Catálogo interno
            </Typography>
          </main>
        </div>
      </div>
    </ProductImportProvider>
  );
}
