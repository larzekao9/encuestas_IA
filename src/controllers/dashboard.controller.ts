import { z } from "zod";
import type { AnalyticsModel, Filters } from "@/models/analytics.model";
import { computeDashboard } from "@/services/dashboard.service";

const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

// Un filtro mal escrito se ignora
const query = z.object({
  desde: optional(z.iso.date()),
  hasta: optional(z.iso.date()),
  categoria: optional(z.string().min(1)),
  producto: optional(z.string().min(1)),
});

export function readFilters(params: unknown) {
  const values = query.parse(params);
  // Hora de Bolivia
  const filters: Filters = {
    from: values.desde ? new Date(`${values.desde}T00:00:00-04:00`) : undefined,
    to: values.hasta ? new Date(`${values.hasta}T23:59:59.999-04:00`) : undefined,
    categoryId: values.categoria,
    productId: values.producto,
  };
  return { values, filters };
}

export async function dashboardController(params: unknown, model: AnalyticsModel) {
  const { values, filters } = readFilters(params);
  const [surveys, deliveries, options] = await Promise.all([
    model.surveys(filters),
    model.deliveries(filters),
    model.filterOptions(),
  ]);
  return { data: computeDashboard(surveys, deliveries, filters), options, values };
}
