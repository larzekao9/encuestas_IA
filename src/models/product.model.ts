import type { Db } from "@/lib/db";

export interface ProductInput {
  name: string;
  categoryId: string;
  species?: string;
  description?: string;
}

export function createProductModel(db: Db) {
  return {
    listCategories: () => db.category.findMany({ select: { id: true, name: true } }),

    listNames: async () =>
      new Set((await db.product.findMany({ select: { name: true } })).map((p) => p.name)),

    // En una transacción: o entran todos o ninguno.
    // Un campo vacío no borra el valor que ya existía.
    upsertMany: (products: ProductInput[]) =>
      db.$transaction(
        products.map((p) =>
          db.product.upsert({ where: { name: p.name }, create: p, update: p }),
        ),
      ),
  };
}

export type ProductModel = ReturnType<typeof createProductModel>;
