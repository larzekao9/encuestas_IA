import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MockAIProvider } from "@/integrations/ai/mock";
import type { AIProvider } from "@/integrations/ai/types";
import { MockWhatsAppProvider } from "@/integrations/whatsapp/mock";
import { createDb } from "@/lib/db";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createAiService } from "@/services/ai.service";
import { createOrderService } from "@/services/order.service";
import { detectGrave } from "@/services/survey-rules";
import { createSurveyService } from "@/services/survey.service";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const db = createDb(testDatabaseUrl());
const surveys = createSurveyService({
  surveys: createSurveyModel(db),
  orders: createOrderModel(db),
  ai: createAiService(new MockAIProvider()),
  whatsapp: new MockWhatsAppProvider(),
  expiryHours: 48,
});
const orders = createOrderService(createOrderModel(db), surveys);

let phone = 100;
async function newOrder(whatsappOptIn = true) {
  const product = await db.product.findFirstOrThrow();
  const driver = await db.deliveryPerson.findFirstOrThrow();
  return orders.create({
    newCustomer: { name: "Cliente Prueba", phone: `+59100000${phone++}`, whatsappOptIn },
    deliveryPersonId: driver.id,
    items: [{ productId: product.id, quantity: 2 }],
  });
}

async function deliveredSurvey() {
  const order = await newOrder();
  await orders.markDelivered(order.id);
  return db.survey.findUniqueOrThrow({ where: { orderId: order.id } });
}

const good = { deliveryScore: 5, productScore: 5, recommendScore: 10 };
const bad = { deliveryScore: 2, productScore: 4, recommendScore: 6 };

beforeAll(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "Category", "Customer", "DeliveryPerson", "User", "WebhookEvent", "WeeklyReport" CASCADE',
  );
  await seedDatabase(db);
});
afterAll(() => db.$disconnect());

describe("entrega", () => {
  it("dos clics, también simultáneos, envían una sola encuesta", async () => {
    const order = await newOrder();
    await orders.markInTransit(order.id);
    const results = await Promise.all([orders.markDelivered(order.id), orders.markDelivered(order.id)]);
    results.push(await orders.markDelivered(order.id));
    expect(results.filter((r) => r === "sent")).toHaveLength(1);
    expect(await db.survey.count({ where: { orderId: order.id } })).toBe(1);
    expect(await db.message.count({ where: { survey: { orderId: order.id } } })).toBe(1);
  });

  it("no envía sin consentimiento", async () => {
    const order = await newOrder(false);
    expect(await orders.markDelivered(order.id)).toBe("no_consent");
    expect(await db.survey.count({ where: { orderId: order.id } })).toBe(0);
  });
});

describe("respuestas", () => {
  it("con notas buenas agradece y termina", async () => {
    const { id } = await deliveredSurvey();
    await surveys.submitForm(id, good);
    const survey = await surveys.get(id);
    expect(survey).toMatchObject({ status: "COMPLETED", followUpCount: 0, alert: null });
    expect(survey.analysis?.sentiment).toBe("POSITIVE");
    await expect(surveys.submitForm(id, good)).rejects.toThrow("ya fue respondida");
  });

  it("con nota baja repregunta como máximo 2 veces", async () => {
    const { id } = await deliveredSurvey();
    await surveys.submitForm(id, bad);
    expect((await surveys.get(id)).status).toBe("FOLLOW_UP");
    expect((await surveys.get(id)).messages.at(-1)?.body).toContain("¿Qué pasó con la entrega");
    await surveys.receiveMessage(id, "Llegó tarde", "a");
    await surveys.receiveMessage(id, "Llegó tarde", "a"); // repetido
    await surveys.receiveMessage(id, "Casi un día", "b");
    const survey = await surveys.get(id);
    expect(survey.status).toBe("COMPLETED");
    expect(survey.messages.filter((m) => m.author === "AI")).toHaveLength(2);
    expect(survey.messages.filter((m) => m.externalId === "reply:a")).toHaveLength(1);
    expect(survey.analysis?.topics).toContain("demora en la entrega");
    expect(survey.alert).toBeNull();
  });

  it("un caso grave alerta al equipo de inmediato, profundiza y después deriva", async () => {
    const { id } = await deliveredSurvey();
    await surveys.submitForm(id, bad);
    await surveys.receiveMessage(id, "Se me murieron tres pollos", "c");
    const open = await surveys.get(id);
    expect(open.status).toBe("FOLLOW_UP");
    expect(open.alert).toMatchObject({ status: "OPEN", handoffAt: null });
    expect(open.messages.at(-1)?.body).toContain("?");
    await surveys.receiveMessage(id, "Desde ayer", "d");
    const survey = await surveys.get(id);
    expect(survey.status).toBe("COMPLETED");
    expect(survey.analysis?.severity).toBe("HIGH");
    expect(survey.alert).toMatchObject({ status: "OPEN" });
    expect(survey.alert?.handoffAt).not.toBeNull();
  });

  it("una encuesta vencida ya no se puede responder", async () => {
    const { id } = await deliveredSurvey();
    await surveys.forceExpire(id);
    await expect(surveys.submitForm(id, good)).rejects.toThrow("venció");
    expect((await surveys.get(id)).status).toBe("EXPIRED");
  });
});

describe("IA con fallos", () => {
  it("reintenta una vez y usa el respaldo", async () => {
    let calls = 0;
    const broken: AIProvider = { name: "roto", model: null, completeJson: async () => (calls++, { mal: 1 }) };
    const analysis = await createAiService(broken).analyze({
      ...bad, productName: "X", customerText: "La bolsa llegó rota",
    });
    expect(calls).toBe(2);
    expect(analysis).toMatchObject({ isFallback: true, temas: ["empaque dañado"] });
  });

  it("descarta repreguntas absurdas o que tutean", async () => {
    for (const mensaje of ["¿Cuál fue el producto que se pudrió?", "¿Podrías contarme qué pasó?", "¿En qué lugar se presentó la demora?"]) {
      const bad_ai: AIProvider = { name: "roto", model: null, completeJson: async () => ({ mensaje, completado: false, derivar: false }) };
      const next = await createAiService(bad_ai).followUp({ ...bad, orderCode: "P", productName: "X", transcript: [], asked: 0 });
      expect(next.mensaje).toContain("¿Podría contarnos");
    }
  });

  it("no deja que el modelo invente un tema grave ni lo repita", async () => {
    const inventor: AIProvider = {
      name: "inventor",
      model: null,
      completeJson: async () => ({
        resumen: "Alergia.", citaCliente: "", temas: ["producto contaminado", "producto contaminado"],
        sentimiento: "negativo", gravedad: "alta", requiereSeguimiento: true,
      }),
    };
    const analysis = await createAiService(inventor).analyze({
      ...bad, productName: "X", customerText: "Le dan alergia a mi mascota. Si, estreñimiento",
    });
    expect(analysis.temas).toEqual(["animales enfermos o muertos"]);
  });

  it("detecta casos graves y respeta la negación", () => {
    expect(detectGrave("El producto tenía moho")).toEqual(["producto contaminado"]);
    expect(detectGrave("Se pudrio")).toEqual(["producto contaminado"]);
    expect(detectGrave("¿Podría venir antes? No se pudrió")).toEqual([]);
    expect(detectGrave("Ningún animal se enfermó y no tenía moho")).toEqual([]);
  });
});

describe("costo de la IA", () => {
  it("una encuesta sin problemas se analiza una sola vez", async () => {
    const mock = new MockAIProvider();
    let analyses = 0;
    const counting: AIProvider = {
      name: "contador",
      model: null,
      completeJson: async (task) => (task.kind === "analysis" && analyses++, mock.completeJson(task)),
    };
    const service = createSurveyService({
      surveys: createSurveyModel(db),
      orders: createOrderModel(db),
      ai: createAiService(counting),
      whatsapp: new MockWhatsAppProvider(),
      expiryHours: 48,
    });
    const survey = await deliveredSurvey();
    await service.submitForm(survey.id, { ...good, comment: "Todo bien" });
    expect(analyses).toBe(1);
    expect((await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).status).toBe("COMPLETED");
  });
});

describe("repreguntas de un pedido con varios productos", () => {
  it("después de la entrega pregunta por el producto que también salió mal", async () => {
    const [first, second] = await db.product.findMany({ take: 2, orderBy: { name: "asc" } });
    const driver = await db.deliveryPerson.findFirstOrThrow();
    const order = await orders.create({
      newCustomer: { name: "Varios", phone: `+59100009${phone++}`, whatsappOptIn: true },
      deliveryPersonId: driver.id,
      items: [{ productId: first!.id, quantity: 1 }, { productId: second!.id, quantity: 1 }],
    });
    await orders.markDelivered(order.id);
    const survey = await db.survey.findUniqueOrThrow({ where: { orderId: order.id } });

    // Entrega 3, producto principal 5, segundo producto 3
    await surveys.submitForm(survey.id, { deliveryScore: 3, productScore: 5, recommendScore: 8 }, { [`p_${second!.id}`]: 3 });
    const lastQuestion = async () =>
      (await db.message.findFirstOrThrow({ where: { surveyId: survey.id, author: "AI" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] })).body;
    expect(await lastQuestion()).toContain("entrega");

    await surveys.receiveMessage(survey.id, "Tardó mucho", "r1");
    expect(await lastQuestion()).toContain(second!.name);
    expect((await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).followUpCount).toBe(2);

    await surveys.receiveMessage(survey.id, "El alimento llegó en mal estado", "r2");
    expect((await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).status).toBe("COMPLETED");
  });
});
