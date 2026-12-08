import { z } from "zod";
import type { AnalyticsModel, Filters } from "@/models/analytics.model";
import { computeDashboard, topicCases, topicTrends } from "@/services/dashboard.service";
import { previousPeriod } from "@/services/report.service";
import { TOPICS } from "@/services/survey-rules";

const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

// Un filtro mal escrito se ignora
const query = z.object({
  desde: optional(z.iso.date()),
  hasta: optional(z.iso.date()),
  categoria: optional(z.string().min(1)),
  producto: optional(z.string().min(1)),
  tema: optional(z.enum(TOPICS)),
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
  const previous = previousPeriod(filters);
  const [surveys, deliveries, options, before] = await Promise.all([
    model.surveys(filters),
    model.deliveries(filters),
    model.filterOptions(),
    previous ? Promise.all([model.surveys(previous), model.deliveries(previous)]) : null,
  ]);
  const data = computeDashboard(surveys, deliveries, filters);
  return {
    data,
    options,
    values,
    // Cuánto cambió cada queja frente al período anterior (solo con Desde y Hasta)
    trends: topicTrends(data, before && computeDashboard(before[0], before[1], previous!)),
    cases: values.tema ? topicCases(surveys, values.tema) : [],
  };
}
