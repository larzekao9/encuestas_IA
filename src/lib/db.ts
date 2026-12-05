import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { loadConfig } from "./config";

export type Db = PrismaClient;

export function createDb(url: string): Db {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

const globalForDb = globalThis as unknown as { db?: Db };

// Una sola conexión, también con la recarga en caliente de Next
export function getDb(): Db {
  return (globalForDb.db ??= createDb(loadConfig().DATABASE_URL));
}
