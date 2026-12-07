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
import { buildFlowData, buildFlowJson, FLOW_CRITERIA_SLOTS, FLOW_PRODUCT_SLOTS, parseFlowAnswers } from "@/services/survey-flow";
import { DEFAULT_FORM, type SurveyForm } from "@/services/survey-form";
import { createSurveyService } from "@/services/survey.service";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const form: SurveyForm = {
  ...DEFAULT_FORM,
  criteria: [{ id: "c_abcd1", text: "¿Coincidió con la descripción?", options: ["No", "Parcialmente", "Sí"], badUpTo: 1 }],
};
const others = [{ productId: "p2", categoryId: "c", name: "CERDO", question: "CERDO: ¿Cómo lo aceptaron?", score: null }];

describe("datos del formulario", () => {
  it("llena los espacios usados y deja ocultos los demás", () => {
    const data = buildFlowData({ productQuestion: "¿Cómo aceptaron las aves el alimento?", otherProducts: others }, form);
    expect(data).toMatchObject({ p0_visible: true, p1_visible: true, p1_q: "CERDO: ¿Cómo lo aceptaron?", p2_visible: false, c0_visible: true, c0_q: "¿Coincidió con la descripción?", c1_visible: false });
    expect(data.delivery_options).toMatchObject([{ id: "1", title: "★ Muy mal" }, {}, {}, {}, { id: "5", title: "★★★★★ Excelente" }]);
    expect(data.recommend_q).toBe("Del 0 al 10, ¿qué tanto recomendaría PROANI?");
    expect(data.comment_q).toBe("¿Quiere dejarnos un comentario?");
    expect(Object.keys(data).filter((k) => /^p\d_visible$/.test(k))).toHaveLength(FLOW_PRODUCT_SLOTS);
    expect(Object.keys(data).filter((k) => /^c\d_visible$/.test(k))).toHaveLength(FLOW_CRITERIA_SLOTS);
  });

  it("el JSON del flow es coherente: cada dato usado está declarado", () => {
    const json = buildFlowJson();
    expect(json.screens.map((s) => s.id)).toEqual(["ENVIO", "CIERRE"]);
    const first = json.screens[0]!;
    const used = [...JSON.stringify(first.layout).matchAll(/\$\{data\.(\w+)\}/g)].map((m) => m[1]!);
    for (const key of used) expect(first.data).toHaveProperty(key);
    // Lo que se pasa a la segunda pantalla también está declarado allí
    const last = json.screens[1]!;
    const forwarded = Object.keys((first.layout.children[1] as { children: { "on-click-action"?: { payload: object } }[] }).children.at(-1)!["on-click-action"]!.payload);
    for (const key of forwarded) expect(last.data).toHaveProperty(key);
  });
});

describe("respuestas del formulario", () => {
  const answers = { delivery: "4", p0: "5", p1: "2", c0: "3", recommend: "9", comment: "  muy bueno  " };

  it("las convierte a lo que espera la encuesta", () => {
    expect(parseFlowAnswers({ productQuestion: null, otherProducts: others }, form, answers)).toEqual({
      scores: { deliveryScore: 4, productScore: 5, recommendScore: 9 },
      comment: "muy bueno",
      extra: { p_p2: 2, c_abcd1: 3 },
    });
  });

  it("rechaza una nota fuera de rango o faltante", () => {
    const survey = { productQuestion: null, otherProducts: others };
    expect(() => parseFlowAnswers(survey, form, { ...answers, delivery: "9" })).toThrow(/entrega/);
    expect(() => parseFlowAnswers(survey, form, { ...answers, c0: "4" })).toThrow();
    expect(() => parseFlowAnswers(survey, form, { ...answers, p1: "" })).toThrow(/CERDO/);
  });
});

const db = createDb(testDatabaseUrl());
const sent: { type: string; to: string; interactive?: { type: string; action: { parameters: Record<string, unknown> } } }[] = [];
const surveys = createSurveyService({
  surveys: createSurveyModel(db),
  orders: createOrderModel(db),
  ai: createAiService(new MockAIProvider()),
  whatsapp: new KapsoProvider("clave-falsa", "num-prueba", { id: "flow-1", mode: "draft" }),
  expiryHours: 48,
});
const orders = createOrderService(createOrderModel(db), surveys);
const deps = { secret: "secreto", phoneNumberId: "num-prueba", events: createWebhookModel(db), surveys };
const phone = "59100000777";
let customers = 0;

let n = 0;
async function receive(message: Record<string, unknown>, from = phone) {
  const key = `flow-${++n}`;
  const raw = JSON.stringify({ phone_number_id: "num-prueba", message: { id: `wamid.${key}`, from, ...message } });
  const headers = new Headers({
    "x-webhook-event": "whatsapp.message.received",
    "x-idempotency-key": key,
    "x-webhook-signature": createHmac("sha256", "secreto").update(raw).digest("hex"),
  });
  await (await kapsoWebhookController(raw, headers, deps))?.();
}
const flowReply = (token: string, answers: Record<string, string>) => ({
  type: "interactive",
  interactive: { type: "nfm_reply", nfm_reply: { name: "flow", response_json: JSON.stringify({ flow_token: token, ...answers }) } },
});

beforeAll(async () => {
  await db.$executeRawUnsafe('TRUNCATE "Category", "Customer", "DeliveryPerson", "User", "WebhookEvent", "WeeklyReport" CASCADE');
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

describe("encuesta por formulario de WhatsApp", () => {
  async function delivered() {
    const product = await db.product.findFirstOrThrow();
    const driver = await db.deliveryPerson.findFirstOrThrow();
    const order = await orders.create({
      newCustomer: { name: "Prueba", phone: `+591000${7000 + ++customers}`, whatsappOptIn: true },
      deliveryPersonId: driver.id,
      items: [{ productId: product.id, quantity: 1 }],
    });
    await orders.markDelivered(order.id);
    return db.survey.findUniqueOrThrow({ where: { orderId: order.id }, include: { order: { include: { customer: true } } } });
  }

  it("envía el formulario con el id de la encuesta y sus textos", async () => {
    const survey = await delivered();
    const message = sent.at(-1)!;
    expect(message.interactive).toMatchObject({
      type: "flow",
      action: { parameters: { flow_id: "flow-1", mode: "draft", flow_token: survey.id, flow_action_payload: { screen: "ENVIO" } } },
    });
    const { data } = message.interactive!.action.parameters.flow_action_payload as { data: Record<string, unknown> };
    expect(data.p0_q).toBe(survey.productQuestion);
  });

  it("si Meta rechaza el formulario, la encuesta sigue por chat", async () => {
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body);
      if (body.interactive?.type === "flow") return new Response('{"error":{"code":131009}}', { status: 400 });
      sent.push(body);
      return new Response("{}");
    }));
    const survey = await delivered();
    vi.stubGlobal("fetch", original);
    expect(sent.at(-1)!.interactive?.type).toBe("list");
    expect((await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).status).toBe("SENT");
  });

  it("al enviar el formulario guarda las notas y sigue con la IA", async () => {
    const survey = await delivered();
    const from = survey.order.customer.phone.replace(/\D/g, "");
    await receive(flowReply(survey.id, { delivery: "5", p0: "4", recommend: "9", comment: "" }), from);
    expect(await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).toMatchObject({
      status: "COMPLETED", deliveryScore: 5, productScore: 4, recommendScore: 9, comment: null,
    });
    expect(await db.analysis.count({ where: { surveyId: survey.id } })).toBe(1);
  });

  it("una nota baja abre la repregunta de la IA", async () => {
    const survey = await delivered();
    const from = survey.order.customer.phone.replace(/\D/g, "");
    await receive(flowReply(survey.id, { delivery: "2", p0: "4", recommend: "6", comment: "tardó mucho" }), from);
    expect(await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).toMatchObject({ status: "FOLLOW_UP", deliveryScore: 2 });
  });

  it("ignora un formulario de otro teléfono y uno repetido", async () => {
    const survey = await delivered();
    const from = survey.order.customer.phone.replace(/\D/g, "");
    await receive(flowReply(survey.id, { delivery: "5", p0: "5", recommend: "10" }), "59199999999");
    expect((await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).status).toBe("SENT");
    await receive(flowReply(survey.id, { delivery: "5", p0: "5", recommend: "10" }), from);
    await receive(flowReply(survey.id, { delivery: "1", p0: "1", recommend: "0" }), from);
    expect(await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).toMatchObject({ deliveryScore: 5, productScore: 5 });
  });

  it("también lee las respuestas que Kapso ya interpretó", async () => {
    const survey = await delivered();
    const from = survey.order.customer.phone.replace(/\D/g, "");
    await receive(
      { type: "interactive", interactive: { type: "nfm_reply" }, kapso: { flow_response: { flow_token: survey.id, delivery: "5", p0: "5", recommend: "10" } } },
      from,
    );
    expect((await db.survey.findUniqueOrThrow({ where: { id: survey.id } })).status).toBe("COMPLETED");
  });
});
