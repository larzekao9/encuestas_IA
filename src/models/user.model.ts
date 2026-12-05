import type { Db } from "@/lib/db";

export function createUserModel(db: Db) {
  return {
    findByEmail: (email: string) => db.user.findUnique({ where: { email } }),
    findById: (id: string) =>
      db.user.findUnique({ where: { id }, select: { id: true, name: true, email: true } }),
    list: () => db.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  };
}
