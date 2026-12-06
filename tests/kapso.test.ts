import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { kapsoWebhookController } from "@/controllers/webhook.controller";
import { MockAIProvider } from "@/integrations/ai/mock";
import { KapsoProvider } from "@/integrations/whatsapp/kapso";
import { createDb } from "@/lib/db";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createWebhookModel } from "@/models/webhook.model";
import { createAiService } from "@/services/ai.service";
import { createOrderService } from "@/services/order.service";
import { createSurveyService } from "@/services/survey.service";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const db = createDb(testDatabaseUrl());
// Nunca sale a internet: fetch está sustituido
const sent: { type: string; to: string }[] = [];
const surveys = createSurveyService({
  surveys: createSurveyModel(db),
  orders: createOrderModel(db),
  ai: createAiService(new MockAIProvider()),
  whatsapp: new KapsoProvider("clave-falsa", "num-prueba"),
  expiryHours: 48,
});
const orders = createOrderService(createOrderModel(db), surveys);
const deps = { secret: "secreto", phoneNumberId: "num-prueba", events: createWebhookModel(db), surveys };
const phone = "59100000555";

let n = 0;
function delivery(content: Record<string, unknown>, key = `k${++n}`) {
  const raw = JSON.stringify({ phone_number_id: "num-prueba", message: { id: `wamid.${key}`, from: phone, ...content } });
  const headers = new Headers({
    "x-webhook-event": "whatsapp.message.received",
    "x-idempotency-key": key,
    "x-webhook-signature": createHmac("sha256", "secreto").update(raw).digest("hex"),
  });
  return { raw, headers };
}
async function receive(content: Record<string, unknown>, key?: string) {
  const { raw, headers } = delivery(content, key);
  await (await kapsoWebhookController(raw, headers, deps))?.();
}
const text = (body: string) => ({ type: "text", text: { body } });

beforeAll(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "Category", "Customer", "DeliveryPerson", "User", "WebhookEvent", "WeeklyReport" CASCADE',
  );
  await seedDatabase(db);
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return new Response("{}");
  }));
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await db.$disconnect();
});

describe("webhook de Kapso", () => {
  it("rechaza una firma falsa", async () => {
    const { raw, headers } = delivery(text("hola"));
    headers.set("x-webhook-signature", "0".repeat(64));
    await expect(kapsoWebhookController(raw, headers, deps)).rejects.toMatchObject({ status: 401 });
  });

  it("hace la encuesta completa por chat y no duplica un webhook repetido", async () => {
    const product = await db.product.findFirstOrThrow();
    const driver = await db.deliveryPerson.findFirstOrThrow();
    const order = await orders.create({
      newCustomer: { name: "Prueba", phone: `+${phone}`, whatsappOptIn: true },
      deliveryPersonId: driver.id,
      items: [{ productId: product.id, quantity: 1 }],
    });
    expect(await orders.markDelivered(order.id)).toBe("sent");
    expect(sent.at(-1)).toMatchObject({ type: "interactive", to: phone });
    const { id } = await db.survey.findUniqueOrThrow({ where: { orderId: order.id } });

    const choice = { type: "interactive", interactive: { list_reply: { id: `deliveryScore:${id}:5`, title: "5 - Excelente" } } };
    await receive(choice, "unica");
    const messages = await db.message.count({ where: { surveyId: id } });
    await receive(choice, "unica");
    expect(await db.message.count({ where: { surveyId: id } })).toBe(messages);

    await receive(text("muy bueno")); // no es una nota: explica cómo responder
    await receive(text("2+2 ?")); // una cuenta tampoco es una nota
    expect((await db.survey.findUniqueOrThrow({ where: { id } })).productScore).toBeNull();
    const help = await db.message.findFirstOrThrow({ where: { surveyId: id, direction: "OUTBOUND" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    expect(help.body).toContain("escriba un número del 1 al 5");
    await receive(text("4"));
    await receive(text("9"));
    await receive(text("no"));

    expect(await db.survey.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "COMPLETED", deliveryScore: 5, productScore: 4, recommendScore: 9, comment: null,
    });
  });
});
