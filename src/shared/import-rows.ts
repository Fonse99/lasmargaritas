import { AppError } from "@/shared/errors";
import { productCodePrefix } from "@/shared/product-code";
import { automaticImportSku, maxImportRecords } from "@/shared/product-import";
import type { ImportRow } from "@/shared/product-import";
import { productSchema } from "@/shared/schemas";
import { measurementUnits, unitLabels } from "@/shared/units";

export const excelHeaders = [
  "SKU",
  "Nombre",
  "Categoría",
  "Descripción",
  "Precio",
  "Stock",
  "Unidad de medida",
] as const;
export const maxExcelBytes = 2 * 1024 * 1024;

const validationReasons: Record<string, string> = {
  sku: "El SKU debe ser texto de hasta 40 caracteres, con letras, números, puntos, guiones o guiones bajos",
  name: "El nombre debe tener entre 2 y 120 caracteres",
  category: "La categoría debe tener entre 2 y 64 caracteres",
  description: "La descripción debe ser texto de hasta 350 caracteres",
  price:
    "El precio debe ser un número no negativo con hasta 2 decimales y estar dentro del rango permitido",
  stock:
    "El stock debe ser un número no negativo y estar dentro del rango permitido. Usa enteros para unidades o hasta 3 decimales para otras medidas",
  unit: "La unidad de medida debe ser Unidad, Litro, Libra o Kilogramo",
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function blank(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && !value.trim())
  );
}

function printed(value: unknown, limit: number) {
  return (typeof value === "number" ? String(value) : text(value))
    .replaceAll("\0", "")
    .slice(0, limit);
}

function parseRow(cells: readonly unknown[], row: number): ImportRow {
  const [sku, name, category, description, price, stock, unit] = cells;
  const reference = { row, sku: printed(sku, 40), name: printed(name, 120) };
  if (cells.some((cell) => typeof cell === "string" && cell.includes("\0"))) {
    return {
      ...reference,
      product: null,
      reason: "La fila contiene caracteres no válidos.",
    };
  }
  if (blank(sku)) {
    return {
      ...reference,
      product: null,
      reason: "El SKU está vacío. Escribe un SKU o usa GENERAR.",
    };
  }
  const label = text(unit).toLowerCase();
  const parsedUnit = blank(unit)
    ? "unit"
    : measurementUnits.find(
        (key) => key === label || unitLabels[key].toLowerCase() === label,
      );
  const result = productSchema.safeParse({
    sku: text(sku),
    name: text(name),
    category: text(category),
    description: blank(description) ? "" : description,
    price,
    stock: blank(stock) ? null : stock,
    unit: parsedUnit ?? "invalid",
  });
  if (!result.success) {
    const reasons = new Set(
      result.error.issues.map(
        (issue) =>
          validationReasons[String(issue.path[0])] ??
          "Revisa los datos de la fila",
      ),
    );
    return {
      ...reference,
      product: null,
      reason: [...reasons].join(". ") + ".",
    };
  }
  const product = result.data;
  if (
    product.sku === automaticImportSku &&
    productCodePrefix(product.name).length !== 2
  ) {
    return {
      ...reference,
      product: null,
      reason: "El nombre necesita al menos dos letras para generar el SKU.",
    };
  }
  return { ...reference, product, reason: null };
}

export function readProducts(
  rows: readonly (readonly unknown[])[],
): readonly ImportRow[] {
  const [header, ...data] = rows;
  const expected =
    header?.length === excelHeaders.length - 1
      ? excelHeaders.slice(0, -1)
      : excelHeaders;
  if (
    !header ||
    header.length !== expected.length ||
    !expected.every((name, index) => name === text(header[index]))
  ) {
    throw new AppError(
      422,
      "excel_headers",
      "Usa la hoja Productos de la plantilla y conserva sus encabezados.",
    );
  }
  const records = data.flatMap((cells, index) =>
    cells.every(blank) ? [] : [parseRow(cells, index + 2)],
  );
  if (records.length > maxImportRecords) {
    throw new AppError(
      422,
      "excel_size",
      "La hoja admite hasta 1.000 registros con datos.",
    );
  }
  return records;
}
