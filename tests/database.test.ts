import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importProductsController } from "@/controllers/product.controller";
import { createDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createProductModel } from "@/models/product.model";
import { seedDatabase } from "../prisma/seed-data";
import { testDatabaseUrl } from "./test-db";

const db = createDb(testDatabaseUrl());
const admin = { email: "prueba@example.com", password: "clave-de-prueba" };

const counts = () =>
  Promise.all([
    db.category.count(), db.product.count(), db.customer.count(), db.order.count(),
    db.survey.count(), db.message.count(), db.alert.count(), db.user.count(),
  ]);

beforeAll(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "Category", "Customer", "DeliveryPerson", "User", "WebhookEvent", "WeeklyReport" CASCADE',
  );
  await seedDatabase(db, admin);
});
afterAll(() => db.$disconnect());

describe("seed", () => {
  it("carga las 8 categorías y los 8 productos, todo marcado como demo", async () => {
    expect(await db.category.count()).toBe(8);
    expect(await db.product.count()).toBe(8);
    expect(await db.order.count({ where: { isDemo: false } })).toBe(0);
    expect(await db.survey.count({ where: { isDemo: false } })).toBe(0);
    const user = await db.user.findUniqueOrThrow({ where: { email: admin.email } });
    expect(verifyPassword(admin.password, user.passwordHash)).toBe(true);
    expect(verifyPassword("otra", user.passwordHash)).toBe(false);
  });

  it("se puede repetir sin duplicar", async () => {
    const before = await counts();
    await seedDatabase(db, admin);
    expect(await counts()).toEqual(before);
  });
});

describe("restricciones", () => {
  it("no permite dos encuestas para un pedido", async () => {
    const { orderId, productId } = await db.survey.findFirstOrThrow();
    await expect(db.survey.create({ data: { orderId, productId } })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("no permite dos productos principales en un pedido", async () => {
    const order = await db.order.findUniqueOrThrow({
      where: { code: "DEMO-2001" },
      include: { items: true },
    });
    const secondary = order.items.find((i) => !i.isPrimary)!;
    await expect(
      db.orderItem.update({ where: { id: secondary.id }, data: { isPrimary: true } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});

describe("importación de productos", () => {
  const model = createProductModel(db);

  it("crea, actualiza y no duplica", async () => {
    const csv = "nombre,categoria,descripcion\nPRODUCTO PRUEBA,porcinos,Texto";
    expect(await importProductsController(csv, model)).toEqual({ created: 1, updated: 0 });
    expect(await importProductsController("nombre,categoria\nPRODUCTO PRUEBA,Vacuno", model))
      .toEqual({ created: 0, updated: 1 });
    const product = await db.product.findUniqueOrThrow({
      where: { name: "PRODUCTO PRUEBA" },
      include: { category: true },
    });
    expect(product.category.name).toBe("Vacuno");
    expect(product.description).toBe("Texto");
  });

  it("no importa nada si hay una categoría desconocida", async () => {
    const before = await db.product.count();
    await expect(
      importProductsController("nombre,categoria\nBUENO,Ovinos\nMALO,Reptiles", model),
    ).rejects.toThrow("Categorías no reconocidas");
    expect(await db.product.count()).toBe(before);
  });
});
