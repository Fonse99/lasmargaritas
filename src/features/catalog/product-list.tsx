"use client";

import Checkbox from "@mui/material/Checkbox";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import GrassRounded from "@mui/icons-material/GrassRounded";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import LocalCafeOutlined from "@mui/icons-material/LocalCafeOutlined";
import LocalDrinkOutlined from "@mui/icons-material/LocalDrinkOutlined";
import SoapOutlined from "@mui/icons-material/SoapOutlined";
import { stockLabel, unitSymbols } from "@/shared/units";
import type { Product } from "@/shared/models";

const currency = new Intl.NumberFormat("es-NI", {
  style: "currency",
  currency: "NIO",
  minimumFractionDigits: 2,
});

export function price(value: number) {
  return currency.format(value);
}

type ProductListProps = Readonly<{
  products: readonly Product[];
  canWrite: boolean;
  canDelete: boolean;
  selected: ReadonlySet<string>;
  onSelect: (product: Product, checked: boolean) => void;
  onSelectAll: (checked: boolean) => void;
  onDetails: (product: Product) => void;
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
}>;

function categoryIcon(category: string) {
  const key = category.toLowerCase();
  if (/grano|básico|despensa/.test(key))
    return { color: "sand", Icon: GrassRounded };
  if (/limpieza|higiene/.test(key))
    return { color: "violet", Icon: SoapOutlined };
  if (/bebida|lácteo/.test(key))
    return { color: "blue", Icon: LocalDrinkOutlined };
  if (/café|infusión/.test(key))
    return { color: "rose", Icon: LocalCafeOutlined };
  if (/enlatado|conserva/.test(key))
    return { color: "sage", Icon: Inventory2Outlined };
  return { color: "sage", Icon: CategoryOutlined };
}

export function StockPill({ stock }: Readonly<{ stock: number | null }>) {
  const status =
    stock === null ? "untracked" : stock === 0 ? "sold-out" : "available";
  const label = {
    untracked: "Sin control",
    "sold-out": "Agotado",
    available: "Disponible",
  }[status];
  return (
    <span className={`stock-pill ${status}`}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

export function ProductList({
  products,
  canWrite,
  canDelete,
  selected,
  onSelect,
  onSelectAll,
  onDetails,
  onEdit,
  onDelete,
}: ProductListProps) {
  const allSelected =
    products.length > 0 && products.every(({ id }) => selected.has(id));
  return (
    <table
      className="product-table catalog-product-table"
      aria-label="Productos del catálogo"
    >
      <thead>
        <tr>
          {canDelete && (
            <th className="product-select">
              <Checkbox
                size="small"
                checked={allSelected}
                indeterminate={selected.size > 0 && !allSelected}
                slotProps={{
                  input: {
                    "aria-label": "Seleccionar todos los productos visibles",
                    "aria-checked":
                      selected.size > 0 && !allSelected ? "mixed" : allSelected,
                  },
                }}
                onChange={(_, checked) => onSelectAll(checked)}
              />
            </th>
          )}
          <th className="product-primary">Producto</th>
          <th className="product-category">Categoría</th>
          <th>Precio</th>
          <th className="product-quantity">Existencias</th>
          <th>Estado</th>
          {(canWrite || canDelete) && (
            <th>
              <span className="sr-only">Acciones</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {products.map((product) => {
          const { color, Icon } = categoryIcon(product.category);
          return (
            <tr
              key={product.id}
              data-selected={selected.has(product.id)}
              onClick={() => onDetails(product)}
            >
              {canDelete && (
                <td
                  className="product-select"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Checkbox
                    size="small"
                    checked={selected.has(product.id)}
                    slotProps={{
                      input: { "aria-label": `Seleccionar ${product.name}` },
                    }}
                    onChange={(_, checked) => onSelect(product, checked)}
                  />
                </td>
              )}
              <td className="product-primary">
                <div className="product-cell">
                  <span className={`product-icon ${color}`}>
                    <Icon fontSize="small" />
                  </span>
                  <div>
                    <Button
                      className="product-name"
                      size="small"
                      onClick={(event) => {
                        event.stopPropagation();
                        onDetails(product);
                      }}
                    >
                      {product.name}
                    </Button>
                    <small>{product.sku}</small>
                  </div>
                </div>
              </td>
              <td className="product-category">{product.category}</td>
              <td className="product-price">
                {price(product.price)}
                {product.unit !== "unit" && (
                  <small className="price-unit">
                    {" "}
                    / {unitSymbols[product.unit]}
                  </small>
                )}
              </td>
              <td className="product-quantity">
                {product.stock === null
                  ? "—"
                  : stockLabel(product.stock, product.unit)}
              </td>
              <td className="product-status">
                <StockPill stock={product.stock} />
              </td>
              {(canWrite || canDelete) && (
                <td
                  className="product-actions"
                  onClick={(event) => event.stopPropagation()}
                >
                  {canWrite && (
                    <Tooltip title="Editar">
                      <IconButton
                        size="small"
                        aria-label={`Editar ${product.name}`}
                        onClick={() => onEdit(product)}
                      >
                        <EditOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                  {canDelete && (
                    <Tooltip title="Eliminar">
                      <IconButton
                        size="small"
                        aria-label={`Eliminar ${product.name}`}
                        onClick={() => onDelete(product)}
                      >
                        <DeleteOutlineRounded fontSize="small" color="error" />
                      </IconButton>
                    </Tooltip>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
