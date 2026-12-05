import "dotenv/config";
import { getDb } from "@/lib/db";
import { seedDatabase } from "./seed-data";

const db = getDb();
try {
  await seedDatabase(db, {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  const [products, orders, surveys] = await Promise.all([
    db.product.count(),
    db.order.count(),
    db.survey.count(),
  ]);
  console.log(`Seed listo: ${products} productos, ${orders} pedidos, ${surveys} encuestas.`);
} finally {
  await db.$disconnect();
}
