import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { saveSurveyFormController } from "@/controllers/survey-form.controller";
import { MockAIProvider } from "@/integrations/ai/mock";
import { KapsoProvider } from "@/integrations/whatsapp/kapso";
import { createDb } from "@/lib/db";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createAiService } from "@/services/ai.service";
import { createOrderService } from "@/services/order.service";
import { DEFAULT_FORM, readAnswers, type SurveyForm } from "@/services/survey-form";
import { createSurveyFormService } from "@/services/survey-form.service";
import { createSurveyService } from "@/services/survey.service";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const db = createDb(testDatabaseUrl());
const ai = createAiService(new MockAIProvider());
const surveyForm = createSurveyFormService({ surveys: createSurveyModel(db), ai });
// Nunca sale a internet: fetch está sustituido
const surveys = createSurveyService({
  surveys: createSurveyModel(db),
  orders: createOrderModel(db),
  ai,
  whatsapp: new KapsoProvider("clave-falsa", "num-prueba"),
  expiryHours: 48,
});
const orders = createOrderService(createOrderModel(db), surveys);

const custom: SurveyForm = {
  ...DEFAULT_FORM,
  greeting: "Buenas {cliente}, ya llegó su {producto}.",
  criteria: [{ id: "c_empaque1", text: "¿Cómo llegó el empaque?", options: ["Roto", "Regular", "Intacto"], badUpTo: 1 }],
  thanks: "Muchas gracias.",
};

let n = 0;
async function deliveredSurvey() {
  const product = await db.product.findFirstOrThrow();
  const driver = await db.deliveryPerson.findFirstOrThrow();
  const phone = `+591000007${10 + n++}`;
  const order = await orders.create({
    newCustomer: { name: "Ana", phone, whatsappOptIn: true },
    deliveryPersonId: driver.id,
    items: [{ productId: product.id, quantity: 1 }],
  });
  await orders.markDelivered(order.id);
  const { id } = await db.survey.findUniqueOrThrow({ where: { orderId: order.id } });
  let m = 0;
  const reply = (text: string, choiceId?: string) =>
    surveys.handleIncoming({ phone, text, choiceId, externalId: `${id}-${m++}` });
  return { id, reply, product };
}

beforeAll(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "Category", "Customer", "DeliveryPerson", "User", "SurveyTemplate" CASCADE',
  );
  await seedDatabase(db);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
  await surveyForm.save(custom);
});
afterAll(async () => {
  await db.surveyTemplate.deleteMany();
  vi.unstubAllGlobals();
  await db.$disconnect();
});

describe("encuesta editable", () => {
  it("usa los textos y criterios del administrador, y repregunta si la respuesta es mala", async () => {
    const { id, reply, product } = await deliveredSurvey();
    const first = (await surveys.get(id)).messages[0].body;
    expect(first).toContain(`Buenas Ana, ya llegó su ${product.name}.`);

    for (const text of ["5", "5", "10"]) await reply(text);
    expect((await surveys.get(id)).messages.at(-1)?.body).toBe("¿Cómo llegó el empaque?");

    // Cambiar la encuesta no altera la que ya está en curso
    await surveyForm.save(DEFAULT_FORM);
    await reply("no sé");
    await reply("roto");
    await reply("no");
    const survey = await surveys.get(id);
    expect(readAnswers(survey.extraAnswers)).toEqual([
      { id: "c_empaque1", question: "¿Cómo llegó el empaque?", value: 1, label: "Roto", bad: true },
    ]);
    expect(survey.status).toBe("FOLLOW_UP");
    await surveyForm.save(custom);
  });

  it("acepta la opción elegida de la lista y termina con el mensaje propio", async () => {
    const { id, reply } = await deliveredSurvey();
    for (const text of ["5", "4", "9"]) await reply(text);
    await reply("Intacto", `c_empaque1:${id}:3`);
    await reply("no");
    const survey = await surveys.get(id);
    expect(survey.status).toBe("COMPLETED");
    expect(survey.messages.at(-1)?.body).toBe("Muchas gracias.");
  });

  it("rechaza una encuesta que WhatsApp no podría enviar", async () => {
    const invalid = { ...custom, criteria: [{ ...custom.criteria[0], options: ["Solo una"] }] };
    await expect(saveSurveyFormController(JSON.stringify(invalid), surveyForm)).rejects.toThrow("al menos 2");
    expect((await surveyForm.get()).criteria[0].options).toHaveLength(3);
  });
});
