"use client";

import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import TextField from "@mui/material/TextField";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import { Pager } from "@/shared/pager";
import { useCursor } from "@/shared/use-cursor";
import { useList } from "@/shared/use-list";
import type { Api } from "@/shared/client";
import type { CursorPage } from "@/shared/paging";

type FilterProps = Readonly<{
  api: Api;
  selected: readonly string[];
  onChange: (values: readonly string[]) => void;
}>;
type DialogProps = FilterProps & Readonly<{ onClose: () => void }>;

export function CategoryOptions({ api, selected, onChange }: FilterProps) {
  const [query, setQuery] = useState("");
  const cursor = useCursor();
  const params = cursor.params;
  if (query) params.set("q", query);
  const { data, loading, error } = useList<CursorPage<string>>(
    api,
    `/products/categories?${params}`,
    cursor.revision,
    120,
  );
  const selectionLimit = selected.length >= 50;

  return (
    <>
      <TextField
        label="Buscar categoría"
        fullWidth
        value={query}
        slotProps={{ htmlInput: { maxLength: 64 } }}
        onChange={(event) => {
          setQuery(event.target.value);
          cursor.reset();
        }}
        sx={{ mb: 1 }}
      />
      {loading && <LinearProgress aria-label="Cargando categorías" />}
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={cursor.restart}>Reintentar</Button>}
        >
          {error}
        </Alert>
      )}
      {data?.items.length === 0 && (
        <p className="category-empty">No hay categorías en esta búsqueda.</p>
      )}
      {selectionLimit && (
        <Alert severity="info">Puedes filtrar por hasta 50 categorías.</Alert>
      )}
      <div className="category-options">
        {data?.items.map((item) => (
          <FormControlLabel
            key={item}
            label={item}
            control={
              <Checkbox
                checked={selected.includes(item)}
                disabled={selectionLimit && !selected.includes(item)}
                onChange={(_, checked) =>
                  onChange(
                    checked
                      ? [...selected, item]
                      : selected.filter((value) => value !== item),
                  )
                }
              />
            }
          />
        ))}
      </div>
      <Pager
        cursor={cursor}
        next={data?.nextCursor ?? null}
        loading={loading}
        label="Paginación de categorías"
      />
    </>
  );
}

function CategoryDialog({ api, selected, onChange, onClose }: DialogProps) {
  const [draft, setDraft] = useState(selected);
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={onClose}
      aria-labelledby="category-title"
    >
      <DialogTitle id="category-title">Filtrar por categorías</DialogTitle>
      <DialogContent dividers>
        <CategoryOptions api={api} selected={draft} onChange={setDraft} />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft([])} disabled={!draft.length}>
          Quitar selección
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
        <Button
          variant="contained"
          onClick={() => {
            onChange(draft);
            onClose();
          }}
        >
          Aplicar{draft.length > 0 ? ` (${draft.length})` : ""}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function CategoryFilter(props: FilterProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        className="category-filter"
        variant="outlined"
        startIcon={<CategoryOutlined />}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {props.selected.length
          ? `Categorías (${props.selected.length})`
          : "Todas las categorías"}
      </Button>
      {open && <CategoryDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
