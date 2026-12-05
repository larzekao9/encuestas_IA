import { readFile } from "node:fs/promises";
import type { Db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createProductModel } from "@/models/product.model";
import { importProducts, parseProductsCsv } from "@/services/product-import.service";
import { CATEGORIES } from "./categories";

// Todo lo que sigue es FICTICIO y queda marcado con isDemo.
// Los teléfonos empiezan con 0 después de +591: no pueden recibir mensajes.
const CUSTOMERS = [
  "Granja Los Tajibos", "Marta Suárez", "Hacienda El Curichi", "Jorge Roca",
  "Piscícola Río Manso", "Lucía Vaca", "Cabaña San Isidro", "Pedro Justiniano",
  "Veterinaria La Huella", "Ana Mendoza", "Rancho Buena Vista", "Carlos Áñez",
];
const DELIVERY_PEOPLE = ["Luis (demo)", "Rosa (demo)", "Mario (demo)"];

interface Scenario {
  delivery: number;
  product: number;
  recommend: number;
  comment?: string;
  sentiment: "POSITIVE" | "NEUTRAL" | "NEGATIVE";
  severity: "LOW" | "MEDIUM" | "HIGH";
  topics: string[];
}

const SCENARIOS: Scenario[] = [
  { delivery: 5, product: 5, recommend: 10, comment: "Todo llegó bien y a tiempo.", sentiment: "POSITIVE", severity: "LOW", topics: [] },
  { delivery: 4, product: 5, recommend: 9, sentiment: "POSITIVE", severity: "LOW", topics: [] },
  { delivery: 2, product: 4, recommend: 6, comment: "El pedido llegó un día tarde.", sentiment: "NEGATIVE", severity: "MEDIUM", topics: ["demora en la entrega"] },
  { delivery: 5, product: 4, recommend: 8, comment: "Buen producto.", sentiment: "POSITIVE", severity: "LOW", topics: [] },
  { delivery: 4, product: 2, recommend: 4, comment: "Casi no lo quieren comer.", sentiment: "NEGATIVE", severity: "MEDIUM", topics: ["rechazo del alimento"] },
  { delivery: 3, product: 3, recommend: 7, comment: "La bolsa llegó un poco rota.", sentiment: "NEUTRAL", severity: "MEDIUM", topics: ["empaque dañado"] },
  { delivery: 4, product: 1, recommend: 2, comment: "El producto tenía moho al abrir la bolsa.", sentiment: "NEGATIVE", severity: "HIGH", topics: ["producto contaminado"] },
  { delivery: 5, product: 5, recommend: 10, sentiment: "POSITIVE", severity: "LOW", topics: [] },
];

const HISTORY_SIZE = 32;
const DAY = 86_400_000;

export async function seedDatabase(db: Db, admin: { email?: string; password?: string } = {}) {
  for (const category of CATEGORIES) {
    await db.category.upsert({ where: { name: category.name }, create: category, update: {} });
  }

  const csv = await readFile(new URL("../data/productos.csv", import.meta.url), "utf8");
  await importProducts(parseProductsCsv(csv), createProductModel(db));
  const products = await db.product.findMany({ orderBy: { name: "asc" } });

  if (admin.email && admin.password) {
    await db.user.upsert({
      where: { email: admin.email },
      create: { email: admin.email, name: "Administrador", passwordHash: hashPassword(admin.password) },
      update: {},
    });
  }

  const customers = [];
  for (const [i, name] of CUSTOMERS.entries()) {
    const phone = `+591000000${String(i + 1).padStart(2, "0")}`;
    // El último cliente no aceptó WhatsApp, para probar esa regla
    const optIn = i !== CUSTOMERS.length - 1;
    customers.push(
      await db.customer.upsert({
        where: { phone },
        create: { name, phone, whatsappOptIn: optIn, optInAt: optIn ? new Date() : null, isDemo: true },
        update: {},
      }),
    );
  }

  const drivers = [];
  for (const name of DELIVERY_PEOPLE) {
    drivers.push(
      await db.deliveryPerson.upsert({ where: { name }, create: { name, isDemo: true }, update: {} }),
    );
  }

  // Pedidos pendientes, para el botón "Entregado"
  const pending = [
    { code: "DEMO-2001", customer: 0, products: [0, 1] },
    { code: "DEMO-2002", customer: 1, products: [3] },
    { code: "DEMO-2003", customer: 2, products: [2] },
    { code: "DEMO-2004", customer: 4, products: [5, 6] },
    { code: "DEMO-2005", customer: 8, products: [4] },
    { code: "DEMO-2006", customer: 11, products: [7] }, // sin consentimiento
  ];
  for (const [i, order] of pending.entries()) {
    await db.order.upsert({
      where: { code: order.code },
      update: {},
      create: {
        code: order.code,
        isDemo: true,
        customerId: customers[order.customer]!.id,
        deliveryPersonId: drivers[i % drivers.length]!.id,
        items: {
          create: order.products.map((p, position) => ({
            productId: products[p % products.length]!.id,
            quantity: position === 0 ? 5 : 1,
            isPrimary: position === 0,
          })),
        },
      },
    });
  }

  // Historial de las últimas semanas, con respuestas de ejemplo
  for (let i = 0; i < HISTORY_SIZE; i++) {
    const code = `DEMO-${1001 + i}`;
    if (await db.order.findUnique({ where: { code } })) continue;

    const product = products[(i * 3) % products.length]!;
    const sentAt = new Date(Date.now() - (HISTORY_SIZE - i) * 1.7 * DAY);
    const answeredAt = new Date(sentAt.getTime() + 3_600_000);
    // 1 de cada 6 no respondió; la mayoría de esas ya venció
    const answered = i % 6 !== 5;
    const scenario = SCENARIOS[(i * 5) % SCENARIOS.length]!;

    const response = answered
      ? {
          status: "COMPLETED" as const,
          deliveryScore: scenario.delivery,
          productScore: scenario.product,
          recommendScore: scenario.recommend,
          comment: scenario.comment,
          respondedAt: answeredAt,
          completedAt: answeredAt,
          messages: scenario.comment
            ? { create: { direction: "INBOUND" as const, author: "CUSTOMER" as const, body: scenario.comment, createdAt: answeredAt } }
            : undefined,
          analysis: {
            create: {
              sentiment: scenario.sentiment,
              severity: scenario.severity,
              topics: scenario.topics,
              requiresFollowUp: scenario.severity !== "LOW",
              customerQuote: scenario.comment ?? "",
              summary: scenario.topics.length ? `Reporta ${scenario.topics.join(", ")}.` : "Experiencia sin problemas.",
              provider: "seed",
              createdAt: answeredAt,
            },
          },
          alert:
            scenario.severity === "HIGH"
              ? { create: { reason: scenario.topics.join(", "), createdAt: answeredAt } }
              : undefined,
        }
      : { status: "EXPIRED" as const };

    await db.order.create({
      data: {
        code,
        status: "DELIVERED",
        deliveredAt: sentAt,
        createdAt: new Date(sentAt.getTime() - 2 * DAY),
        isDemo: true,
        customerId: customers[i % (customers.length - 1)]!.id,
        deliveryPersonId: drivers[i % drivers.length]!.id,
        items: { create: { productId: product.id, quantity: 1 + (i % 4), isPrimary: true } },
        survey: {
          create: {
            productId: product.id,
            isDemo: true,
            sentAt,
            createdAt: sentAt,
            expiresAt: new Date(sentAt.getTime() + 2 * DAY),
            ...response,
          },
        },
      },
    });
  }
}
