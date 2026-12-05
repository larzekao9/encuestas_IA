import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

const detail = {
  customer: true,
  deliveryPerson: true,
  items: { include: { product: { include: { category: true } } }, orderBy: { isPrimary: "desc" } },
  survey: true,
} satisfies Prisma.OrderInclude;

export type OrderDetail = Prisma.OrderGetPayload<{ include: typeof detail }>;

export function createOrderModel(db: Db) {
  return {
    findDetail: (id: string) => db.order.findUnique({ where: { id }, include: detail }),

    list: () =>
      db.order.findMany({ include: detail, orderBy: { createdAt: "desc" }, take: 100 }),

    options: async () => {
      const [customers, products, deliveryPeople] = await Promise.all([
        db.customer.findMany({ orderBy: { name: "asc" } }),
        db.product.findMany({ include: { category: true }, orderBy: { name: "asc" } }),
        db.deliveryPerson.findMany({ orderBy: { name: "asc" } }),
      ]);
      return { customers, products, deliveryPeople };
    },

    findCustomerByPhone: (phone: string) => db.customer.findUnique({ where: { phone } }),

    count: () => db.order.count(),

    create: (data: Prisma.OrderCreateInput) => db.order.create({ data }),

    async changeStatus(id: string, from: OrderStatus[], data: Prisma.OrderUpdateManyMutationInput) {
      const { count } = await db.order.updateMany({ where: { id, status: { in: from } }, data });
      return count === 1;
    },
  };
}

export type OrderModel = ReturnType<typeof createOrderModel>;
export type OrderOptions = Awaited<ReturnType<OrderModel["options"]>>;
