import "dotenv/config";
import { readFile } from "node:fs/promises";
import { importProductsController } from "@/controllers/product.controller";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { createProductModel } from "@/models/product.model";

const path = process.argv[2] ?? "data/productos.csv";
const db = getDb();
try {
  const result = await importProductsController(
    await readFile(path, "utf8"),
    createProductModel(db),
  );
  console.log(`Importación lista: ${result.created} nuevos, ${result.updated} actualizados.`);
} catch (error) {
  console.error((error as Error).message);
  if (error instanceof AppError) for (const detail of error.details) console.error(`  - ${detail}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
