import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

export function createWebhookModel(db: Db) {
  return {
    // false si esa entrega ya se había recibido
    async register(idempotencyKey: string, event: string, payload: Prisma.InputJsonValue) {
      const { count } = await db.webhookEvent.createMany({
        data: [{ idempotencyKey, event, payload }],
        skipDuplicates: true,
      });
      return count === 1;
    },
    finish: (idempotencyKey: string, error?: string) =>
      db.webhookEvent.update({
        where: { idempotencyKey },
        data: { processedAt: new Date(), error: error?.slice(0, 500) },
      }),
  };
}

export type WebhookModel = ReturnType<typeof createWebhookModel>;
