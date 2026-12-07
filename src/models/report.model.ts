import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

export function createReportModel(db: Db) {
  return {
    save: (data: { filters: Prisma.InputJsonValue; content: Prisma.InputJsonValue; isFallback: boolean }) =>
      db.savedReport.create({ data }),
    recent: (limit = 10) => db.savedReport.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
  };
}

export type ReportModel = ReturnType<typeof createReportModel>;
