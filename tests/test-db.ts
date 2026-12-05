import "dotenv/config";

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  // Las pruebas borran datos: nunca contra la base de trabajo
  if (!url || !new URL(url).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL debe apuntar a una base terminada en _test");
  }
  return url;
}
