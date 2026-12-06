import { z } from "zod";
import { measurementUnits } from "@/shared/units";

export const productSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/),
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(64),
    description: z.string().trim().max(350),
    price: z.number().min(0).max(999999999.99).multipleOf(0.01),
    unit: z.enum(measurementUnits).default("unit"),
    stock: z.number().min(0).max(100000000).multipleOf(0.001).nullable(),
  })
  .refine(
    (product) =>
      product.unit !== "unit" ||
      product.stock === null ||
      Number.isInteger(product.stock),
    { path: ["stock"] },
  );

export const productNameForCodeSchema = z.object({
  name: z.string().trim().min(2).max(120),
});
export const newProductSchema = productSchema.safeExtend({
  reservationId: z.uuid().optional(),
});

const permissions = z
  .object({
    read: z.boolean(),
    write: z.boolean(),
    delete: z.boolean(),
  })
  .refine((value) => value.read || !(value.write || value.delete));

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/),
  password: z.string().min(1).max(128),
});

export const versionSchema = z.number().int().min(1).max(2147483647);

export const accountSchema = loginSchema.extend({
  displayName: z.string().trim().min(2).max(80),
  password: z.union([z.literal(""), z.string().min(12).max(128)]),
  active: z.boolean(),
  permissions,
});

export const pageQuerySchema = z.object({
  limit: z
    .enum(["10", "20", "50"])
    .default("10")
    .transform((value) => Number(value)),
  cursor: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,1024}$/)
    .optional(),
});
export const categoryQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(64).default(""),
});
export const catalogQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(120).default(""),
  stock: z.array(z.enum(["available", "soldOut", "untracked"])).max(3),
  category: z.array(z.string().trim().min(2).max(64)).max(50),
});
