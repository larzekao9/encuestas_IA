import type { AlertStatus, Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

const include = {
  assignee: { select: { id: true, name: true } },
  survey: {
    include: {
      order: { include: { customer: true } },
      product: true,
      analysis: true,
      messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  },
} satisfies Prisma.AlertInclude;

export type AlertDetail = Prisma.AlertGetPayload<{ include: typeof include }>;

export function createAlertModel(db: Db) {
  return {
    // Primero las abiertas
    list: () => db.alert.findMany({ include, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 200 }),
    find: (id: string) => db.alert.findUnique({ where: { id }, include }),
    update: (id: string, data: { status: AlertStatus; assigneeId: string | null; notes: string | null }) =>
      db.alert.update({ where: { id }, data }),
  };
}

export type AlertModel = ReturnType<typeof createAlertModel>;
