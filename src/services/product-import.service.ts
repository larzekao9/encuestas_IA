import { parse } from "csv-parse/sync";
import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { ProductModel } from "@/models/product.model";

const REQUIRED_COLUMNS = ["nombre", "categoria"];

const optionalText = z
  .string()
  .optional()
  .transform((v) => v || undefined);

const rowSchema = z.object({
  nombre: z.string().min(1, "el nombre es obligatorio").max(120, "nombre demasiado largo"),
  categoria: z.string().min(1, "la categoría es obligatoria"),
  especie: optionalText,
  descripcion: optionalText,
});

export type ProductRow = z.infer<typeof rowSchema>;

// Compara sin mayúsculas, tildes ni espacios sobrantes
const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export function parseProductsCsv(content: string): ProductRow[] {
  // Excel en español suele exportar con punto y coma
  const header = content.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = header.includes(";") ? ";" : ",";

  let records: Record<string, string>[];
  try {
    records = parse(content, {
      bom: true,
      delimiter,
      trim: true,
      skip_empty_lines: true,
      columns: (names: string[]) => names.map(normalize),
    });
  } catch (error) {
    throw new ValidationError("El CSV no se puede leer", [(error as Error).message]);
  }

  if (records.length === 0) throw new ValidationError("El CSV no tiene productos");
  const missing = REQUIRED_COLUMNS.filter((c) => !(c in records[0]!));
  if (missing.length) throw new ValidationError(`Faltan columnas: ${missing.join(", ")}`);

  const rows: ProductRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  records.forEach((record, index) => {
    const line = index + 2; // la línea 1 es la cabecera
    const result = rowSchema.safeParse(record);
    if (!result.success) {
      errors.push(...result.error.issues.map((i) => `Línea ${line}: ${i.message}`));
    } else if (seen.has(normalize(result.data.nombre))) {
      errors.push(`Línea ${line}: producto repetido "${result.data.nombre}"`);
    } else {
      seen.add(normalize(result.data.nombre));
      rows.push(result.data);
    }
  });

  if (errors.length) throw new ValidationError("El CSV tiene errores", errors);
  return rows;
}

export async function importProducts(rows: ProductRow[], model: ProductModel) {
  const categories = new Map(
    (await model.listCategories()).map((c) => [normalize(c.name), c.id]),
  );
  const unknown = rows.filter((r) => !categories.has(normalize(r.categoria)));
  if (unknown.length) {
    throw new ValidationError(
      "Categorías no reconocidas",
      unknown.map((r) => `${r.nombre}: "${r.categoria}"`),
    );
  }

  const existing = await model.listNames();
  await model.upsertMany(
    rows.map((r) => ({
      name: r.nombre,
      categoryId: categories.get(normalize(r.categoria))!,
      species: r.especie,
      description: r.descripcion,
    })),
  );

  const updated = rows.filter((r) => existing.has(r.nombre)).length;
  return { created: rows.length - updated, updated };
}
