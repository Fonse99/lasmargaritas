"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import { json, message } from "@/shared/client";
import type { Api } from "@/shared/client";
import { AppError } from "@/shared/errors";
import type { Product } from "@/shared/models";
import { isProductCodeForName, productCodePrefix } from "@/shared/product-code";
import type { ProductCode } from "@/shared/product-code";
import { productSchema } from "@/shared/schemas";
import { measurementUnits, unitLabels } from "@/shared/units";
import type { MeasurementUnit } from "@/shared/units";
import { useMutation } from "@/shared/use-mutation";

type ProductDialogProps = Readonly<{
  product: Product | null;
  api: Api;
  onClose: () => void;
  onSaved: (notice: string) => void;
  onRefresh: () => void;
}>;

export function ProductDialog({
  product,
  api,
  onClose,
  onSaved,
  onRefresh,
}: ProductDialogProps) {
  const [name, setName] = useState(product?.name ?? "");
  const [sku, setSku] = useState("");
  const [reservation, setReservation] = useState<ProductCode | null>(null);
  const [generating, setGenerating] = useState(false);
  const [tracked, setTracked] = useState(
    product ? product.stock !== null : true,
  );
  const [unit, setUnit] = useState<MeasurementUnit>(product?.unit ?? "unit");
  const [quantity, setQuantity] = useState(String(product?.stock ?? 0));
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const { busy, send } = useMutation(api);

  const selectedCode =
    reservation?.sku === sku.trim().toUpperCase() ? reservation : null;

  function changeName(next: string) {
    setName(next);
    if (selectedCode && !isProductCodeForName(selectedCode.sku, next)) {
      setSku("");
    }
  }

  async function releaseReservation() {
    if (!reservation) return;
    await send("/products/release-code", {
      ...json("POST", { reservationId: reservation.reservationId }),
      keepalive: true,
    });
    setReservation(null);
    if (selectedCode) setSku("");
  }

  async function closeForm() {
    try {
      await releaseReservation();
    } catch {
      // PostgreSQL makes abandoned reservations available after their timeout.
    }
    onClose();
  }

  async function generateCode() {
    setError("");
    setGenerating(true);
    try {
      await releaseReservation();
      const code = await send<ProductCode>(
        "/products/generate-code",
        json("POST", { name: name.trim() }),
      );
      setReservation(code);
      setSku(code.sku);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setGenerating(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const parsed = productSchema.safeParse({
      sku: product?.sku ?? sku,
      name,
      category: values.get("category"),
      description: values.get("description"),
      price: Number(values.get("price")),
      unit,
      stock: tracked ? Number(quantity) : null,
    });
    if (!parsed.success) {
      const invalidStock = parsed.error.issues.some(
        (issue) => issue.path[0] === "stock",
      );
      setError(
        invalidStock
          ? "Revisa las existencias. Usa un entero para unidades o hasta tres decimales para otras medidas."
          : "Revisa los campos. El SKU admite letras, números, puntos, guiones y guiones bajos.",
      );
      return;
    }
    setError("");
    try {
      if (product)
        await send(
          `/products/${product.id}`,
          json("PATCH", { product: parsed.data, version: product.version }),
        );
      else {
        if (!selectedCode) await releaseReservation();
        await send(
          "/products",
          json("POST", {
            ...parsed.data,
            ...(selectedCode
              ? { reservationId: selectedCode.reservationId }
              : {}),
          }),
        );
      }
      onSaved(product ? "Producto actualizado." : "Producto agregado.");
    } catch (caught) {
      setError(message(caught));
      setConflict(
        caught instanceof AppError &&
          (caught.code === "version_conflict" || caught.status === 404),
      );
    }
  }

  return (
    <Dialog
      open
      onClose={busy ? undefined : () => void closeForm()}
      fullWidth
      maxWidth="sm"
      aria-labelledby="product-title"
    >
      <form onSubmit={(event) => void submit(event)}>
        <DialogTitle id="product-title">
          {product ? "Editar producto" : "Nuevo producto"}
        </DialogTitle>
        <DialogContent dividers className="form-grid">
          {error && (
            <Alert
              className="form-full"
              severity="error"
              action={
                conflict ? (
                  <Button onClick={onRefresh}>Actualizar catálogo</Button>
                ) : undefined
              }
            >
              {error}
            </Alert>
          )}
          <TextField
            className="form-full"
            name="name"
            label="Nombre del producto"
            value={name}
            onChange={(event) => changeName(event.target.value)}
            disabled={busy}
            required
            autoFocus
            slotProps={{ htmlInput: { minLength: 2, maxLength: 120 } }}
          />
          <div
            className={product ? undefined : "form-full product-code-controls"}
          >
            <TextField
              fullWidth
              name="sku"
              label="Código / SKU"
              value={product?.sku ?? sku}
              onChange={
                product ? undefined : (event) => setSku(event.target.value)
              }
              disabled={busy}
              required={!product}
              helperText={
                product
                  ? "El SKU se conserva después de guardar."
                  : selectedCode
                    ? "Código reservado."
                    : "Escribe un SKU o genera un código a partir del nombre."
              }
              slotProps={{
                input: { readOnly: Boolean(product) },
                htmlInput: { maxLength: 40 },
              }}
            />
            {!product && (
              <Button
                type="button"
                variant="outlined"
                startIcon={<AutoAwesomeOutlined />}
                disabled={productCodePrefix(name).length !== 2}
                aria-disabled={busy}
                onClick={() => {
                  if (!busy) void generateCode();
                }}
              >
                {generating ? "Generando…" : "Generar código"}
              </Button>
            )}
          </div>
          <TextField
            name="category"
            className={product ? undefined : "form-full"}
            label="Categoría"
            defaultValue={product?.category}
            required
            slotProps={{ htmlInput: { minLength: 2, maxLength: 64 } }}
          />
          <TextField
            className="form-full"
            name="description"
            label="Descripción"
            defaultValue={product?.description ?? ""}
            multiline
            minRows={2}
            slotProps={{ htmlInput: { maxLength: 350 } }}
          />
          <TextField
            name="price"
            label="Precio en córdobas"
            type="number"
            defaultValue={product?.price}
            required
            slotProps={{
              htmlInput: { min: 0, max: 999999999.99, step: ".01" },
            }}
          />
          <TextField
            select
            label="Unidad de medida"
            value={unit}
            onChange={(event) => setUnit(event.target.value as MeasurementUnit)}
          >
            {measurementUnits.map((item) => (
              <MenuItem key={item} value={item}>
                {unitLabels[item]}
              </MenuItem>
            ))}
          </TextField>
          {tracked && (
            <TextField
              name="stock"
              label="Existencias"
              type="number"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
              slotProps={{
                htmlInput: {
                  min: 0,
                  max: 100000000,
                  step: unit === "unit" ? 1 : 0.001,
                },
              }}
            />
          )}
          <FormControlLabel
            className="form-full"
            control={
              <Switch
                checked={tracked}
                onChange={(event) => setTracked(event.target.checked)}
              />
            }
            label="Controlar existencias"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => void closeForm()} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={busy || conflict}>
            Guardar producto
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
