"use client";

import { useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import IconButton from "@mui/material/IconButton";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import InputAdornment from "@mui/material/InputAdornment";
import InputLabel from "@mui/material/InputLabel";
import LinearProgress from "@mui/material/LinearProgress";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Snackbar from "@mui/material/Snackbar";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddRounded from "@mui/icons-material/AddRounded";
import CheckCircleOutlineRounded from "@mui/icons-material/CheckCircleOutlineRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import FileUploadOutlined from "@mui/icons-material/FileUploadOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import RemoveCircleOutlineRounded from "@mui/icons-material/RemoveCircleOutlineRounded";
import FilterListRounded from "@mui/icons-material/FilterListRounded";
import QrCodeScannerRounded from "@mui/icons-material/QrCodeScannerRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import {
  ProductFiltersDialog,
  stockFilters,
} from "@/features/catalog/product-filters-dialog";
import { CategoryFilter } from "@/features/catalog/category-filter";
import { useImportControls } from "@/features/catalog/product-import-provider";
import { ProductDialog } from "@/features/catalog/product-dialog";
import { ProductScannerDialog } from "@/features/catalog/product-scanner-dialog";
import { price, ProductList, StockPill } from "@/features/catalog/product-list";
import { json, message } from "@/shared/client";
import type { Api } from "@/shared/client";
import type {
  Catalog,
  Product,
  ProductSelection,
  StockFilter,
  User,
} from "@/shared/models";
import { Pager } from "@/shared/pager";
import { useCursor } from "@/shared/use-cursor";
import { useList } from "@/shared/use-list";
import { useMutation } from "@/shared/use-mutation";
import { stockLabel, unitLabels } from "@/shared/units";

type CatalogViewProps = Readonly<{ api: Api; user: User; readOnly?: boolean }>;
type ActiveDialog =
  | { type: "create" }
  | { type: "edit" | "detail" | "delete"; product: Product }
  | { type: "bulk"; items: readonly ProductSelection[] };

export function CatalogView({ api, user, readOnly = false }: CatalogViewProps) {
  const canRead = user.role === "admin" || user.permissions.read;
  const canWrite =
    !readOnly && (user.role === "admin" || user.permissions.write);
  const canDelete =
    !readOnly && (user.role === "admin" || user.permissions.delete);
  const [query, setQuery] = useState("");
  const [categories, setCategories] = useState<readonly string[]>([]);
  const [stock, setStock] = useState<StockFilter[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedCode, setScannedCode] = useState("");
  const scannerSound = useRef<AudioContext | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const cursor = useCursor();
  const imports = useImportControls();
  const params = cursor.params;
  if (query) params.set("q", query);
  for (const category of categories) params.append("category", category);
  for (const status of stock) params.append("stock", status);
  const {
    data: catalog,
    loading,
    error,
  } = useList<Catalog>(
    api,
    canRead ? `/products?${params}` : null,
    cursor.revision + imports.revision,
    query ? 175 : 0,
  );
  const { send, busy } = useMutation(api);

  useEffect(
    () => () => {
      const sound = scannerSound.current;
      if (sound) void sound.close().catch(() => {});
    },
    [],
  );

  function openScanner() {
    try {
      const sound = (scannerSound.current ??= new AudioContext());
      void sound.resume().catch(() => {});
    } catch {
      // Visual feedback is always available.
    }
    setScannerOpen(true);
  }

  function confirmScan() {
    const sound = scannerSound.current;
    if (sound?.state !== "running") return;
    const tone = sound.createOscillator();
    const volume = sound.createGain();
    const end = sound.currentTime + 0.13;
    tone.frequency.value = 880;
    volume.gain.value = 0.12;
    volume.gain.exponentialRampToValueAtTime(0.001, end);
    tone.connect(volume).connect(sound.destination);
    tone.start();
    tone.stop(end);
  }

  function clearSelected() {
    setSelected(new Set());
  }

  function resetFilters() {
    cursor.reset();
    clearSelected();
  }

  function search(value: string) {
    setQuery(value);
    setScannedCode("");
    resetFilters();
  }

  function refresh() {
    setDialog(null);
    clearSelected();
    cursor.restart();
  }

  function saved(text: string) {
    setNotice(text);
    refresh();
  }

  function selectProduct(product: Product, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(product.id);
      else next.delete(product.id);
      return next;
    });
  }

  function confirmDelete(product: Product) {
    setDeleteError("");
    setDialog({ type: "delete", product });
  }

  async function remove() {
    setDeleteError("");
    try {
      if (dialog?.type === "bulk") {
        const { deleted } = await send<{ deleted: number }>(
          "/products/bulk",
          json("DELETE", { items: dialog.items }),
        );
        saved(`Productos eliminados: ${deleted}.`);
      }
      if (dialog?.type === "delete") {
        await send(
          `/products/${dialog.product.id}`,
          json("DELETE", { version: dialog.product.version }),
        );
        saved("Producto eliminado del catálogo.");
      }
    } catch (caught) {
      setDeleteError(message(caught));
    }
  }

  const summary = catalog?.summary;
  const metrics = [
    {
      title: "Total de productos",
      value: summary?.total,
      Icon: Inventory2Outlined,
      color: "blue",
    },
    {
      title: "Con existencias",
      value: summary?.available,
      Icon: CheckCircleOutlineRounded,
      color: "sage",
    },
    {
      title: "Agotados",
      value: summary?.soldOut,
      Icon: RemoveCircleOutlineRounded,
      color: "sand",
    },
  ];
  const matches = catalog?.matches ?? 0;
  const filtered = Boolean(query || categories.length || stock.length);
  const products = catalog?.products ?? [];
  const selection = products.filter(({ id }) => selected.has(id));

  if (!canRead) {
    return (
      <Alert severity="info">
        Tu cuenta aún no tiene permiso para consultar productos.
      </Alert>
    );
  }

  return (
    <>
      <div className="metrics">
        {metrics.map(({ title, value, Icon, color }) => (
          <section className="metric" key={title} aria-label={title}>
            <span className={`metric-icon ${color}`}>
              <Icon fontSize="small" />
            </span>
            <div>
              <span>{title}</span>
              <strong>{value ?? "—"}</strong>
            </div>
          </section>
        ))}
      </div>
      <section className="catalog-panel">
        <div className="catalog-heading catalog-heading-actions">
          <div>
            <Typography component="h1" variant="h3" sx={{ fontSize: 26 }}>
              Productos
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              aria-live="polite"
            >
              {loading
                ? "Cargando productos…"
                : `${matches} ${matches === 1 ? "producto" : "productos"} ${filtered ? "en la búsqueda" : "en el catálogo"}`}
            </Typography>
          </div>
          {canWrite && (
            <div className="catalog-actions">
              <Button
                className="catalog-import"
                variant="outlined"
                startIcon={<FileUploadOutlined />}
                onClick={imports.open}
              >
                Importar Excel
              </Button>
              <Button
                variant="contained"
                color="primary"
                startIcon={<AddRounded />}
                onClick={() => setDialog({ type: "create" })}
              >
                Nuevo producto
              </Button>
            </div>
          )}
        </div>
        <div className="catalog-filters">
          <TextField
            label="Buscar por nombre o código"
            value={query}
            onChange={(event) => search(event.target.value)}
            slotProps={{
              htmlInput: { maxLength: 120 },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      edge="end"
                      aria-label="Escanear código"
                      aria-haspopup="dialog"
                      aria-expanded={scannerOpen}
                      onClick={openScanner}
                    >
                      <QrCodeScannerRounded />
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          <IconButton
            className="compact-filter-button"
            aria-label="Filtros"
            aria-haspopup="dialog"
            aria-expanded={filtersOpen}
            color={categories.length || stock.length ? "primary" : "default"}
            data-filtered={Boolean(categories.length || stock.length)}
            onClick={() => setFiltersOpen(true)}
          >
            <FilterListRounded />
          </IconButton>
          <div className="desktop-catalog-filters">
            <CategoryFilter
              api={api}
              selected={categories}
              onChange={(values) => {
                setCategories(values);
                resetFilters();
              }}
            />
            <FormControl size="small">
              <InputLabel shrink id="stock-filter-label">
                Estado
              </InputLabel>
              <Select
                labelId="stock-filter-label"
                label="Estado"
                multiple
                displayEmpty
                value={stock}
                onChange={(event) => {
                  const values = event.target.value;
                  setStock(
                    typeof values === "string"
                      ? (values.split(",") as StockFilter[])
                      : values,
                  );
                  resetFilters();
                }}
                renderValue={(values) =>
                  values.length
                    ? stockFilters
                        .filter(({ value }) => values.includes(value))
                        .map(({ label }) => label)
                        .join(", ")
                    : "Todos los estados"
                }
              >
                {stockFilters.map((option) => (
                  <MenuItem value={option.value} key={option.value}>
                    <Checkbox
                      size="small"
                      checked={stock.includes(option.value)}
                      tabIndex={-1}
                      disableRipple
                    />
                    <ListItemText primary={option.label} />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </div>
        </div>
        {scannedCode && (
          <Alert
            role="status"
            severity={catalog && matches === 0 ? "warning" : "info"}
            sx={{ mx: 2, mb: 1 }}
          >
            Código leído: {scannedCode}.
            {catalog &&
              matches === 0 &&
              (categories.length || stock.length
                ? " No hay coincidencias con los filtros activos."
                : " No hay coincidencias. Comprueba que esté registrado como SKU.")}
          </Alert>
        )}
        {loading && <LinearProgress aria-label="Cargando productos" />}
        {error && (
          <Alert
            severity="error"
            sx={{ m: 2 }}
            action={<Button onClick={refresh}>Reintentar</Button>}
          >
            {error}
          </Alert>
        )}
        {selection.length > 0 && (
          <div className="selection-toolbar">
            <strong aria-live="polite">
              {selection.length}{" "}
              {selection.length === 1 ? "seleccionado" : "seleccionados"}
            </strong>
            <Button onClick={clearSelected}>Limpiar selección</Button>
            <Button
              color="error"
              variant="outlined"
              startIcon={<DeleteOutlineRounded />}
              onClick={() => {
                setDeleteError("");
                setDialog({
                  type: "bulk",
                  items: selection.map(({ id, version }) => ({ id, version })),
                });
              }}
            >
              Eliminar selección
            </Button>
          </div>
        )}
        {products.length > 0 && (
          <ProductList
            products={products}
            canWrite={canWrite}
            canDelete={canDelete}
            selected={selected}
            onSelect={selectProduct}
            onSelectAll={(checked) =>
              setSelected(new Set(checked ? products.map(({ id }) => id) : []))
            }
            onDetails={(product) => setDialog({ type: "detail", product })}
            onEdit={(product) => setDialog({ type: "edit", product })}
            onDelete={confirmDelete}
          />
        )}
        {catalog && !products.length && !(scannedCode && matches === 0) && (
          <div className="empty-state">
            <Inventory2Outlined />
            <Typography>
              {cursor.hasPrevious
                ? "Ya no hay productos en este tramo del catálogo."
                : filtered
                  ? "No hay productos que coincidan con los filtros."
                  : "Aún no hay productos en el catálogo."}
            </Typography>
          </div>
        )}
        <Pager
          cursor={cursor}
          next={catalog?.nextCursor ?? null}
          loading={loading}
          label="Paginación de productos"
          onNavigate={clearSelected}
        />
      </section>
      {scannerOpen && (
        <ProductScannerDialog
          api={api}
          onDetected={confirmScan}
          onClose={() => setScannerOpen(false)}
          onRead={(sku) => {
            search(sku);
            setScannedCode(sku);
            setScannerOpen(false);
          }}
        />
      )}
      {filtersOpen && (
        <ProductFiltersDialog
          api={api}
          categories={categories}
          stock={stock}
          onClose={() => setFiltersOpen(false)}
          onApply={(nextCategories, nextStock) => {
            setCategories(nextCategories);
            setStock(nextStock);
            resetFilters();
            setFiltersOpen(false);
          }}
        />
      )}
      {(dialog?.type === "create" || dialog?.type === "edit") && (
        <ProductDialog
          product={"product" in dialog ? dialog.product : null}
          api={api}
          onClose={() => setDialog(null)}
          onSaved={saved}
          onRefresh={refresh}
        />
      )}
      {dialog?.type === "detail" && (
        <Dialog
          open
          fullWidth
          maxWidth="md"
          onClose={() => setDialog(null)}
          aria-labelledby="detail-title"
        >
          <DialogTitle
            id="detail-heading"
            sx={{
              bgcolor: "primary.main",
              color: "primary.contrastText",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 1,
              overflowWrap: "anywhere",
            }}
          >
            <span id="detail-title">{dialog.product.name}</span>
            <IconButton
              aria-label="Cerrar detalles"
              color="inherit"
              size="small"
              sx={{ flexShrink: 0 }}
              onClick={() => setDialog(null)}
            >
              <CloseRounded />
            </IconButton>
          </DialogTitle>
          <DialogContent dividers className="product-detail">
            <div className="detail-meta">
              <Typography color="text.secondary">
                {dialog.product.category} · {dialog.product.sku}
              </Typography>
              <StockPill stock={dialog.product.stock} />
            </div>
            <dl className="detail-facts">
              <div>
                <dt>Precio</dt>
                <dd>{price(dialog.product.price)}</dd>
              </div>
              <div>
                <dt>Unidad de medida</dt>
                <dd>{unitLabels[dialog.product.unit]}</dd>
              </div>
              <div>
                <dt>Existencias</dt>
                <dd>
                  {dialog.product.stock === null
                    ? "Sin control"
                    : stockLabel(dialog.product.stock, dialog.product.unit)}
                </dd>
              </div>
            </dl>
            {dialog.product.description && (
              <Typography>{dialog.product.description}</Typography>
            )}
          </DialogContent>
          {(canWrite || canDelete) && (
            <DialogActions>
              {canWrite && (
                <Button
                  variant="outlined"
                  startIcon={<EditOutlined />}
                  onClick={() =>
                    setDialog({ type: "edit", product: dialog.product })
                  }
                >
                  Editar
                </Button>
              )}
              {canDelete && (
                <Button
                  color="error"
                  variant="contained"
                  startIcon={<DeleteOutlineRounded />}
                  onClick={() => confirmDelete(dialog.product)}
                >
                  Eliminar
                </Button>
              )}
            </DialogActions>
          )}
        </Dialog>
      )}
      {(dialog?.type === "delete" || dialog?.type === "bulk") && (
        <Dialog
          open
          onClose={busy ? undefined : () => setDialog(null)}
          aria-labelledby="delete-title"
        >
          <DialogTitle id="delete-title">
            {dialog.type === "bulk"
              ? "Eliminar selección"
              : "Eliminar producto"}
          </DialogTitle>
          <DialogContent dividers>
            <Typography>
              {dialog.type === "bulk"
                ? `¿Eliminar ${dialog.items.length} ${dialog.items.length === 1 ? "producto seleccionado" : "productos seleccionados"} del catálogo?`
                : `¿Eliminar ${dialog.product.name} del catálogo?`}
            </Typography>
            {deleteError && (
              <Alert
                severity="error"
                sx={{ mt: 2 }}
                action={<Button onClick={refresh}>Actualizar catálogo</Button>}
              >
                {deleteError}
              </Alert>
            )}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={busy}
              variant="contained"
              color="error"
              onClick={() => void remove()}
            >
              Eliminar
            </Button>
          </DialogActions>
        </Dialog>
      )}
      <Snackbar
        open={Boolean(notice)}
        autoHideDuration={5000}
        onClose={() => setNotice("")}
        message={notice}
      />
    </>
  );
}
