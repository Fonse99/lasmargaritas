import { AppError } from "@/shared/errors";

export const productCodeReservationMinutes = 30;

export type ProductCode = Readonly<{
  sku: string;
  reservationId: string;
}>;

export function productCodePrefix(name: string) {
  return (
    name
      .normalize("NFD")
      .match(/[a-zA-Z]/g)
      ?.slice(0, 2)
      .join("")
      .toUpperCase() ?? ""
  );
}

export function isProductCodeForName(sku: string, name: string) {
  const prefix = productCodePrefix(name);
  return prefix.length === 2 && sku.startsWith(`${prefix}-`);
}

export function requireUnchangedSku(savedSku: string, submittedSku: string) {
  if (savedSku !== submittedSku) {
    throw new AppError(
      409,
      "sku_immutable",
      "El SKU de un producto guardado no se puede cambiar.",
    );
  }
}
