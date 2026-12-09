import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

const detail = {
  customer: true,
  deliveryPerson: true,
  items: { include: { product: { include: { category: true } } }, orderBy: { isPrimary: "desc" } },
  survey: true,
} satisfies Prisma.OrderInclude;

export type OrderDetail = Prisma.OrderGetPayload<{ include: typeof detail }>;

// Los productos que llegan de otro sistema entran aquí hasta que el administrador los reclasifique
const GENERAL_CATEGORY = {
  name: "General",
  guide: "Estado en que llegó el producto y si cumplió lo que el cliente esperaba",
};

export interface IngestedOrder {
  code: string;
  customer: { name: string; phone: string; optIn: boolean };
  deliveryPerson: string | null;
  // El primero es el producto principal
  items: { name: string; quantity: number }[];
}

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

    findByCode: (code: string) => db.order.findUnique({ where: { code }, select: { id: true } }),

    // Pedido que llega ya entregado desde otro sistema: cliente, repartidor y productos
    // se crean si no existen (en una sola transacción)
    ingestDelivered: (input: IngestedOrder) =>
      db.$transaction(async (tx) => {
        const category = await tx.category.upsert({
          where: { name: GENERAL_CATEGORY.name },
          create: GENERAL_CATEGORY,
          update: {},
        });
        const { name, phone, optIn } = input.customer;
        const known = await tx.customer.findUnique({ where: { phone } });
        const customer = known
          ? optIn && !known.whatsappOptIn
            ? await tx.customer.update({ where: { id: known.id }, data: { whatsappOptIn: true, optInAt: new Date() } })
            : known
          : await tx.customer.create({ data: { name, phone, whatsappOptIn: optIn, optInAt: optIn ? new Date() : null } });
        const deliveryPerson = input.deliveryPerson
          ? await tx.deliveryPerson.upsert({ where: { name: input.deliveryPerson }, create: { name: input.deliveryPerson }, update: {} })
          : null;
        const items = [];
        for (const [i, item] of input.items.entries()) {
          const product = await tx.product.upsert({
            where: { name: item.name },
            create: { name: item.name, categoryId: category.id },
            update: {},
          });
          items.push({ productId: product.id, quantity: item.quantity, isPrimary: i === 0 });
        }
        return tx.order.create({
          data: {
            code: input.code,
            status: "DELIVERED",
            deliveredAt: new Date(),
            customerId: customer.id,
            deliveryPersonId: deliveryPerson?.id ?? null,
            items: { create: items },
          },
          select: { id: true },
        });
      }),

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
