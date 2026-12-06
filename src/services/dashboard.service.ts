// Todas las cifras se calculan aquí con código; la IA solo aporta temas y sentimiento
import type { AnalyticsModel, Filters } from "@/models/analytics.model";
import { readAnswers, readProducts } from "./survey-form";

type SurveyRow = Awaited<ReturnType<AnalyticsModel["surveys"]>>[number];
type DeliveryRow = Awaited<ReturnType<AnalyticsModel["deliveries"]>>[number];

const average = (values: number[]) =>
  values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;

const percent = (part: number, total: number) => (total ? Math.round((part / total) * 100) : null);

// Notas de todos los productos del pedido; con filtro, solo las del producto o categoría elegidos
function productRatings(s: SurveyRow, { productId, categoryId }: Filters) {
  return [
    { productId: s.productId, categoryId: s.product.categoryId, name: s.product.name, score: s.productScore },
    ...readProducts(s.otherProducts),
  ].filter(
    (p): p is typeof p & { score: number } =>
      p.score !== null && (!productId || p.productId === productId) && (!categoryId || p.categoryId === categoryId),
  );
}

export function computeDashboard(surveys: SurveyRow[], deliveries: DeliveryRow[], filters: Filters = {}) {
  const answered = surveys.filter((s) => s.respondedAt);
  // Satisfacción: porcentaje de notas 4 y 5 (entrega y producto)
  const notes = answered
    .flatMap((s) => [s.deliveryScore, ...productRatings(s, filters).map((p) => p.score)])
    .filter((n): n is number => n !== null);
  const recommend = answered.map((s) => s.recommendScore).filter((n): n is number => n !== null);
  const promoters = recommend.filter((n) => n >= 9).length;
  const detractors = recommend.filter((n) => n <= 6).length;

  const byProduct = new Map<string, number[]>();
  const topics = new Map<string, number>();
  for (const s of answered) {
    for (const { name, score } of productRatings(s, filters)) {
      byProduct.set(name, [...(byProduct.get(name) ?? []), score]);
    }
    if (s.analysis && s.analysis.sentiment !== "POSITIVE") {
      for (const topic of s.analysis.topics) topics.set(topic, (topics.get(topic) ?? 0) + 1);
    }
  }

  // Criterios propios: cuántas veces se eligió cada respuesta
  const criteria = new Map<string, { question: string; total: number; bad: number; labels: Map<string, number> }>();
  for (const a of answered.flatMap((s) => readAnswers(s.extraAnswers))) {
    const item = criteria.get(a.id) ?? { question: a.question, total: 0, bad: 0, labels: new Map<string, number>() };
    item.question = a.question;
    item.total++;
    if (a.bad) item.bad++;
    item.labels.set(a.label, (item.labels.get(a.label) ?? 0) + 1);
    criteria.set(a.id, item);
  }

  const drivers = new Map<string, DeliveryRow[]>();
  for (const order of deliveries) {
    const name = order.deliveryPerson?.name ?? "Sin asignar";
    drivers.set(name, [...(drivers.get(name) ?? []), order]);
  }

  return {
    sent: surveys.length,
    answered: answered.length,
    responseRate: percent(answered.length, surveys.length),
    satisfaction: percent(notes.filter((n) => n >= 4).length, notes.length),
    nps: recommend.length ? Math.round(((promoters - detractors) / recommend.length) * 100) : null,
    products: [...byProduct]
      .map(([name, values]) => ({ name, value: average(values)!, count: values.length }))
      .sort((a, b) => b.value - a.value || b.count - a.count),
    topics: [...topics].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    criteria: [...criteria].map(([id, c]) => ({
      id,
      question: c.question,
      total: c.total,
      badPercent: percent(c.bad, c.total)!,
      answers: [...c.labels].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    })),
    drivers: [...drivers]
      .map(([name, orders]) => ({
        name,
        deliveries: orders.length,
        deliveryAverage: average(
          orders.map((o) => o.survey?.deliveryScore).filter((n): n is number => typeof n === "number"),
        ),
      }))
      .sort((a, b) => b.deliveries - a.deliveries),
  };
}

export type Dashboard = ReturnType<typeof computeDashboard>;
