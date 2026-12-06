import type { AnalyticsModel, Filters } from "@/models/analytics.model";
import type { AiService } from "./ai.service";
import { computeDashboard } from "./dashboard.service";
import { productNames } from "./survey-form";
import { ValidationError } from "@/lib/errors";

const MAX_COMMENTS = 40;

export function createReportService({ analytics, ai }: { analytics: AnalyticsModel; ai: AiService }) {
  return {
    async generate(filters: Filters) {
      const [surveys, deliveries] = await Promise.all([analytics.surveys(filters), analytics.deliveries(filters)]);
      const d = computeDashboard(surveys, deliveries, filters);
      if (!d.answered) throw new ValidationError("No hay encuestas respondidas en este período");

      const serious = surveys.filter((s) => s.analysis?.severity === "HIGH").length;
      const figures = [
        `Encuestas enviadas: ${d.sent}. Respondidas: ${d.answered} (${d.responseRate} %).`,
        `Satisfacción (notas 4 y 5): ${d.satisfaction} %. NPS: ${d.nps} (de -100 a 100).`,
        `Casos de gravedad alta: ${serious}.`,
        ...d.products.map((p) => `Producto ${p.name}: nota ${p.value} de 5 (respuestas: ${p.count}).`),
        ...d.topics.map((t) => `Queja "${t.name}": ${t.value} (encuestas).`),
        ...d.criteria.map((c) => `Criterio "${c.question}": ${c.badPercent} % respuestas malas de ${c.total}.`),
      ];
      const comments = surveys
        .filter((s) => s.analysis)
        .map((s) => `${productNames(s)}: ${s.analysis!.customerQuote || s.analysis!.summary}`)
        .slice(-MAX_COMMENTS);

      const report = await ai.report({ figures, comments });
      return { ...report, figures, generatedAt: new Date().toISOString() };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
export type Report = Awaited<ReturnType<ReportService["generate"]>>;
