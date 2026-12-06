import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MockAIProvider } from "@/integrations/ai/mock";
import { KapsoProvider } from "@/integrations/whatsapp/kapso";
import { createDb } from "@/lib/db";
import { createAnalyticsModel } from "@/models/analytics.model";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createAiService } from "@/services/ai.service";
import { computeDashboard } from "@/services/dashboard.service";
import { createOrderService } from "@/services/order.service";
import { productScores } from "@/services/survey-form";
import { createSurveyService } from "@/services/survey.service";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const db = createDb(testDatabaseUrl());
// Nunca sale a internet: fetch está sustituido
const surveys = createSurveyService({
  surveys: createSurveyModel(db),
  orders: createOrderModel(db),
  ai: createAiService(new MockAIProvider()),
  whatsapp: new KapsoProvider("clave-falsa", "num-prueba"),
  expiryHours: 48,
});
const orders = createOrderService(createOrderModel(db), surveys);

let n = 0;
async function deliver() {
  const [first, second] = await db.product.findMany({ orderBy: { name: "asc" }, take: 2 });
  const driver = await db.deliveryPerson.findFirstOrThrow();
  const phone = `+591000008${10 + n++}`;
  const order = await orders.create({
    newCustomer: { name: "Ana", phone, whatsappOptIn: true },
    deliveryPersonId: driver.id,
    items: [{ productId: first.id, quantity: 1 }, { productId: second.id, quantity: 1 }],
  });
  await orders.markDelivered(order.id);
  const { id } = await db.survey.findUniqueOrThrow({ where: { orderId: order.id } });
  let m = 0;
  const reply = (text: string) => surveys.handleIncoming({ phone, text, externalId: `${id}-${m++}` });
  return { id, reply, first, second };
}
const lastMessage = async (id: string) => (await surveys.get(id)).messages.at(-1)!.body;

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Category", "Customer", "DeliveryPerson", "User", "SurveyTemplate" CASCADE');
  await seedDatabase(db);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await db.$disconnect();
});

describe("pedido con varios productos", () => {
  it("pregunta cada producto, guarda su nota y el dashboard cuenta todas", async () => {
    const { id, reply, first, second } = await deliver();
    await reply("5");
    expect(await lastMessage(id)).toContain(first.name);
    await reply("5");
    expect(await lastMessage(id)).toContain(second.name);
    await reply("2");
    await reply("9");
    await reply("no");

    const survey = await surveys.get(id);
    expect(productScores(survey)).toEqual([{ name: first.name, score: 5 }, { name: second.name, score: 2 }]);
    expect(survey.status).toBe("FOLLOW_UP");
    expect(await lastMessage(id)).toContain(second.name);

    const rows = await createAnalyticsModel(db).surveys({ productId: second.id });
    expect(computeDashboard(rows.filter((r) => r.id === id), [], { productId: second.id }).products).toEqual([{ name: second.name, value: 2, count: 1 }]);
  });

  it("si el comentario no dice de qué producto habla, lo pregunta", async () => {
    const { id, reply, first, second } = await deliver();
    for (const text of ["5", "5", "4", "9", "La bolsa llegó rota"]) await reply(text);
    expect(await lastMessage(id)).toBe(`¿Sobre cuál producto es su comentario: ${first.name} o ${second.name}?`);
  });
});
