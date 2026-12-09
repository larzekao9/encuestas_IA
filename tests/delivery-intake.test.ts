import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkApiKey, deliveryController, normalizePhone } from "@/controllers/delivery.controller";
import { MockAIProvider } from "@/integrations/ai/mock";
import { MockWhatsAppProvider } from "@/integrations/whatsapp/mock";
import { createDb } from "@/lib/db";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createAiService } from "@/services/ai.service";
import { createDeliveryIntakeService } from "@/services/delivery-intake.service";
import { createSurveyService } from "@/services/survey.service";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const db = createDb(testDatabaseUrl());
const orders = createOrderModel(db);
const surveys = createSurveyService({
  surveys: createSurveyModel(db),
  orders,
  ai: createAiService(new MockAIProvider()),
  whatsapp: new MockWhatsAppProvider(),
  expiryHours: 48,
});
const intake = createDeliveryIntakeService(orders, surveys);

const payload = (extra: Record<string, unknown> = {}) => ({
  codigo: "DMS-0001",
  cliente: { nombre: "Juan Pérez", telefono: "71234567", carnet: "1234567" },
  distribuidor: "Carlos Mamani",
  total: 350,
  productos: [
    { codigo: "A001", nombre: "Alimento para peces 25 kg", cantidad: 2 },
    { codigo: "B002", nombre: "Sal mineral 10 kg", cantidad: 1 },
  ],
  ...extra,
});

beforeAll(async () => {
  await seedDatabase(db);
});

afterAll(async () => {
  await db.$disconnect();
});

describe("entrega desde el sistema externo", () => {
  it("crea pedido entregado, cliente, productos y encuesta", async () => {
    const result = await deliveryController(payload(), intake);
    expect(result).toMatchObject({ created: true, survey: "sent" });

    const order = await db.order.findUniqueOrThrow({
      where: { code: "DMS-0001" },
      include: { customer: true, deliveryPerson: true, items: { include: { product: { include: { category: true } } } }, survey: true },
    });
    expect(order.status).toBe("DELIVERED");
    expect(order.customer).toMatchObject({ phone: "+59171234567", whatsappOptIn: true });
    expect(order.deliveryPerson?.name).toBe("Carlos Mamani");
    expect(order.items.map((i) => [i.product.name, i.quantity, i.isPrimary, i.product.category.name])).toEqual([
      ["Alimento para peces 25 kg", 2, true, "General"],
      ["Sal mineral 10 kg", 1, false, "General"],
    ]);
    expect(order.survey?.status).toBe("SENT");
  });

  it("repetir el aviso no duplica pedido ni encuesta", async () => {
    const result = await deliveryController(payload(), intake);
    expect(result).toMatchObject({ created: false, survey: "already_sent" });
    expect(await db.order.count({ where: { code: "DMS-0001" } })).toBe(1);
    expect(await db.survey.count({ where: { order: { code: "DMS-0001" } } })).toBe(1);
  });

  it("dos avisos a la vez crean un solo pedido", async () => {
    const results = await Promise.all([
      deliveryController(payload({ codigo: "DMS-0002" }), intake),
      deliveryController(payload({ codigo: "DMS-0002" }), intake),
    ]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await db.survey.count({ where: { order: { code: "DMS-0002" } } })).toBe(1);
  });

  it("no envía la encuesta si el cliente no tiene WhatsApp habilitado", async () => {
    const result = await deliveryController(
      payload({ codigo: "DMS-0003", cliente: { nombre: "Sin WA", telefono: "+59172222222", whatsapp: false } }),
      intake,
    );
    expect(result.survey).toBe("no_consent");
  });

  it("suma un producto repetido y usa el código si falta el nombre", async () => {
    await deliveryController(
      payload({ codigo: "DMS-0004", productos: [{ codigo: "X9", cantidad: 1 }, { codigo: "X9", cantidad: 2 }] }),
      intake,
    );
    const items = await db.orderItem.findMany({ where: { order: { code: "DMS-0004" } }, include: { product: true } });
    expect(items.map((i) => [i.product.name, i.quantity])).toEqual([["X9", 3]]);
  });

  it("informa qué campo está mal", async () => {
    await expect(deliveryController({ codigo: "X", cliente: { nombre: "A", telefono: "123" }, productos: [] }, intake)).rejects.toMatchObject({
      status: 400,
      details: expect.arrayContaining([expect.stringContaining("cliente.telefono"), expect.stringContaining("productos")]),
    });
  });
});

describe("clave y teléfono", () => {
  it("exige la clave", () => {
    expect(() => checkApiKey("a", undefined)).toThrow(expect.objectContaining({ status: 503 }));
    expect(() => checkApiKey(null, "secreta")).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => checkApiKey("otra", "secreta")).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => checkApiKey("secreta", "secreta")).not.toThrow();
  });

  it("normaliza teléfonos bolivianos", () => {
    expect(normalizePhone("71234567")).toBe("+59171234567");
    expect(normalizePhone("712-34567")).toBe("+59171234567");
    expect(normalizePhone("+591 71234567")).toBe("+59171234567");
    expect(normalizePhone("59171234567")).toBe("+59171234567");
  });
});
