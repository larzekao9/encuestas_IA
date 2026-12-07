"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/app/auth";
import { readFilters } from "@/controllers/dashboard.controller";
import { getContainer } from "@/lib/container";
import type { Report } from "@/services/report.service";
import { guard } from "./guard";

export async function generateReport(values: Record<string, string | undefined>) {
  await requireUser();
  let report: Report | undefined;
  const state = await guard(async () => {
    report = await getContainer().reports.generate(readFilters(values).filters, readFilters(values).values);
  });
  if (report) revalidatePath("/dashboard");
  return { ...state, report };
}
