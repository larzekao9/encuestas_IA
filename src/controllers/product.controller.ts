import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { ProductModel } from "@/models/product.model";
import { importProducts, parseProductsCsv } from "@/services/product-import.service";

const input = z.string().min(1).max(1_000_000);

export async function importProductsController(csv: unknown, model: ProductModel) {
  const result = input.safeParse(csv);
  if (!result.success) throw new ValidationError("El archivo está vacío o es demasiado grande");
  return importProducts(parseProductsCsv(result.data), model);
}
