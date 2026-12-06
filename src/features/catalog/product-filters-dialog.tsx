"use client";

import { useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Typography from "@mui/material/Typography";
import { CategoryOptions } from "@/features/catalog/category-filter";
import type { Api } from "@/shared/client";
import type { StockFilter } from "@/shared/models";

export const stockFilters = [
  { value: "available", label: "Disponibles" },
  { value: "soldOut", label: "Agotados" },
  { value: "untracked", label: "Sin control de stock" },
] as const;

type Props = Readonly<{
  api: Api;
  categories: readonly string[];
  stock: StockFilter[];
  onClose: () => void;
  onApply: (categories: readonly string[], stock: StockFilter[]) => void;
}>;

export function ProductFiltersDialog({
  api,
  categories,
  stock,
  onClose,
  onApply,
}: Props) {
  const [draftCategories, setDraftCategories] = useState(categories);
  const [draftStock, setDraftStock] = useState(stock);

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={onClose}
      aria-labelledby="product-filters-title"
    >
      <DialogTitle id="product-filters-title">Filtros de productos</DialogTitle>
      <DialogContent dividers className="product-filter-groups">
        <Box component="section" aria-labelledby="product-stock-heading">
          <Typography
            component="h3"
            variant="subtitle1"
            id="product-stock-heading"
          >
            Estado
          </Typography>
          <div className="category-options">
            {stockFilters.map(({ label, value }) => (
              <FormControlLabel
                key={value}
                label={label}
                control={
                  <Checkbox
                    checked={draftStock.includes(value)}
                    onChange={(_, checked) =>
                      setDraftStock((current) =>
                        checked
                          ? [...current, value]
                          : current.filter((item) => item !== value),
                      )
                    }
                  />
                }
              />
            ))}
          </div>
        </Box>
        <Box component="section" aria-labelledby="product-categories-heading">
          <Typography
            component="h3"
            variant="subtitle1"
            id="product-categories-heading"
            sx={{ mb: 1 }}
          >
            Categorías
          </Typography>
          <CategoryOptions
            api={api}
            selected={draftCategories}
            onChange={setDraftCategories}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button
          disabled={!draftCategories.length && !draftStock.length}
          onClick={() => {
            setDraftCategories([]);
            setDraftStock([]);
          }}
        >
          Limpiar filtros
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
        <Button
          variant="contained"
          onClick={() => onApply(draftCategories, draftStock)}
        >
          Aplicar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
