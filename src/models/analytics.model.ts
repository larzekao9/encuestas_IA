import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

export interface Filters {
  from?: Date;
  to?: Date;
  categoryId?: string;
  productId?: string;
}

export function createAnalyticsModel(db: Db) {
  return {
    surveys: ({ from, to, categoryId, productId }: Filters) =>
      db.survey.findMany({
        where: { sentAt: { not: null, gte: from, lte: to }, productId, product: { categoryId } },
        include: { product: true, analysis: true },
      }),

    deliveries: ({ from, to, categoryId, productId }: Filters) => {
      const primary: Prisma.OrderItemWhereInput = { isPrimary: true, productId, product: { categoryId } };
      return db.order.findMany({
        where: { status: "DELIVERED", deliveredAt: { gte: from, lte: to }, items: { some: primary } },
        include: { deliveryPerson: true, survey: true },
      });
    },

    filterOptions: async () => ({
      categories: await db.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
      products: await db.product.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    }),
  };
}

export type AnalyticsModel = ReturnType<typeof createAnalyticsModel>;
