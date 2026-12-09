import type { ReportFacts } from "@/integrations/ai/types";
import type { AnalyticsModel, Filters } from "@/models/analytics.model";
import type { ReportModel } from "@/models/report.model";
import type { AiService } from "./ai.service";
import { computeDashboard, MIN_PRODUCT_RESPONSES, type Dashboard } from "./dashboard.service";
import { productNames } from "./survey-form";
import { ValidationError } from "@/lib/errors";

const MAX_COMMENTS = 40;
const pct = (value: number | null) => (value === null ? "sin datos" : `${value} %`);
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

type SurveyRow = Awaited<ReturnType<AnalyticsModel["surveys"]>>[number];

// Con las dos fechas, el período anterior es el tramo inmediato de la misma duración
export function previousPeriod(filters: Filters): Filters | null {
  const { from, to } = filters;
  if (!from || !to) return null;
  const length = to.getTime() - from.getTime() + 1;
  return { ...filters, from: new Date(from.getTime() - length), to: new Date(from.getTime() - 1) };
}

// Primero lo que más importa: casos graves, luego quejas, luego el resto (lo más reciente primero)
export function pickComments(surveys: SurveyRow[], limit = MAX_COMMENTS) {
  const rank = (s: SurveyRow) => (s.analysis!.severity === "HIGH" ? 0 : s.analysis!.sentiment === "NEGATIVE" ? 1 : 2);
  const time = (s: SurveyRow) => s.respondedAt?.getTime() ?? 0;
  return surveys
    .filter((s) => s.analysis)
    .sort((a, b) => rank(a) - rank(b) || time(b) - time(a))
    .slice(0, limit)
    .map((s) => `${productNames(s)}: ${s.analysis!.customerQuote || s.analysis!.summary}`);
}

function comparison(now: Dashboard, before: Dashboard) {
  if (!before.answered) return null;
  const parts = [
    now.satisfaction !== null && before.satisfaction !== null
      ? `satisfacción ${before.satisfaction} % → ${now.satisfaction} % (${signed(now.satisfaction - before.satisfaction)} puntos)`
      : null,
    now.nps !== null && before.nps !== null ? `NPS ${before.nps} → ${now.nps} (${signed(now.nps - before.nps)} puntos)` : null,
    `respondidas ${before.answered} → ${now.answered}`,
  ].filter(Boolean);
  return `Frente al período anterior de la misma duración: ${parts.join(", ")}.`;
}

export function createReportService({ analytics, ai, saved }: { analytics: AnalyticsModel; ai: AiService; saved: ReportModel }) {
  return {
    async generate(filters: Filters, values: Record<string, string | undefined> = {}) {
      const [surveys, deliveries] = await Promise.all([analytics.surveys(filters), analytics.deliveries(filters)]);
      const d = computeDashboard(surveys, deliveries, filters);
      if (!d.answered) throw new ValidationError("No hay encuestas respondidas en este período");

      const serious = surveys.filter((s) => s.analysis?.severity === "HIGH").length;
      const previous = previousPeriod(filters);
      const change = previous
        ? comparison(d, computeDashboard(await analytics.surveys(previous), await analytics.deliveries(previous), previous))
        : null;
      const figures = [
        `Encuestas enviadas: ${d.sent}. Respondidas: ${d.answered} (${d.responseRate} %).`,
        `Satisfacción de entrega (notas 4 y 5): ${pct(d.deliverySatisfaction)} (${d.deliveryCount} respuestas). Satisfacción de producto (notas 4 y 5): ${pct(d.productSatisfaction)} (${d.productCount} respuestas). NPS: ${d.nps} (de -100 a 100).`,
        // Es la gravedad que cada análisis le dio a la encuesta; no es lo mismo que los temas graves
        `Encuestas con gravedad alta según su análisis: ${serious}.`,
        ...(change ? [change] : []),
        ...d.products.map((p) => `Producto ${p.name}: nota ${p.value} de 5 (respuestas: ${p.count}).`),
        ...d.topics.map((t) => `Queja "${t.name}": ${t.value} (encuestas).`),
        ...d.criteria.map((c) => `Criterio "${c.question}": ${c.badPercent} % respuestas malas de ${c.total}.`),
      ];
      const reliable = d.products.filter((p) => p.count >= MIN_PRODUCT_RESPONSES);
      const facts: ReportFacts = {
        sent: d.sent,
        answered: d.answered,
        responseRate: d.responseRate,
        satisfaction: d.satisfaction,
        deliverySatisfaction: d.deliverySatisfaction,
        productSatisfaction: d.productSatisfaction,
        nps: d.nps,
        serious,
        // Solo con productos que tengan respuestas suficientes, y con dos o más para poder comparar
        best: reliable.length > 1 ? reliable[0] : undefined,
        worst: reliable.length > 1 ? reliable.at(-1) : undefined,
        topTopic: d.topics[0],
        change: change ?? undefined,
      };

      const report = await ai.report({ figures, comments: pickComments(surveys), facts });
      const content = { ...report, figures, generatedAt: new Date().toISOString() };
      const row = await saved.save({ filters: values, content, isFallback: report.isFallback });
      return { ...content, id: row.id };
    },

    // Los últimos reportes, para volver a verlos sin pagar otra vez a la IA
    async history(limit = 10) {
      return (await saved.recent(limit)).map((row) => ({
        id: row.id,
        filters: row.filters as Record<string, string | undefined>,
        report: { ...(row.content as Omit<Report, "id">), id: row.id },
      }));
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
export type Report = Awaited<ReturnType<ReportService["generate"]>>;
export type SavedReportItem = Awaited<ReturnType<ReportService["history"]>>[number];
