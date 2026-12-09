// Todas las cifras se calculan aquí con código; la IA solo aporta temas y sentimiento
import type { AnalyticsModel, Filters } from "@/models/analytics.model";
import { readAnswers, readProducts } from "./survey-form";
import { effectiveTopics } from "./survey-rules";

type SurveyRow = Awaited<ReturnType<AnalyticsModel["surveys"]>>[number];
type DeliveryRow = Awaited<ReturnType<AnalyticsModel["deliveries"]>>[number];

// Un producto con una o dos notas todavía no dice nada: no se destaca como mejor ni peor
export const MIN_PRODUCT_RESPONSES = 3;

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
  // Por separado, para que una mala entrega no se esconda detrás de un buen producto
  const deliveryNotes = answered.map((s) => s.deliveryScore).filter((n): n is number => n !== null);
  const productNotes = answered.flatMap((s) => productRatings(s, filters).map((p) => p.score));
  const recommend = answered.map((s) => s.recommendScore).filter((n): n is number => n !== null);
  const promoters = recommend.filter((n) => n >= 9).length;
  const detractors = recommend.filter((n) => n <= 6).length;

  const byProduct = new Map<string, number[]>();
  const byCategory = new Map<string, number[]>();
  const topics = new Map<string, number>();
  for (const s of answered) {
    for (const { name, score, categoryId } of productRatings(s, filters)) {
      byProduct.set(name, [...(byProduct.get(name) ?? []), score]);
      byCategory.set(categoryId, [...(byCategory.get(categoryId) ?? []), score]);
    }
    // Lo que corrigió una persona cuenta siempre; lo de la IA, solo si no es una respuesta positiva
    if (s.analysis && (s.analysis.correctedAt || s.analysis.sentiment !== "POSITIVE")) {
      for (const topic of effectiveTopics(s.analysis)) topics.set(topic, (topics.get(topic) ?? 0) + 1);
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
    deliverySatisfaction: percent(deliveryNotes.filter((n) => n >= 4).length, deliveryNotes.length),
    deliveryCount: deliveryNotes.length,
    productSatisfaction: percent(productNotes.filter((n) => n >= 4).length, productNotes.length),
    productCount: productNotes.length,
    satisfaction: percent(notes.filter((n) => n >= 4).length, notes.length),
    npsCount: recommend.length,
    nps: recommend.length ? Math.round(((promoters - detractors) / recommend.length) * 100) : null,
    products: [...byProduct]
      .map(([name, values]) => ({ name, value: average(values)!, count: values.length }))
      .sort((a, b) => b.value - a.value || b.count - a.count),
    // El nombre de la categoría lo pone la pantalla; con cientos de productos esto sigue siendo corto
    categories: [...byCategory]
      .map(([id, values]) => ({ id, value: average(values)!, count: values.length }))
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

const share = (d: Dashboard, topic: string) =>
  d.answered ? Math.round(((d.topics.find((t) => t.name === topic)?.value ?? 0) / d.answered) * 100) : 0;

// Puntos porcentuales que cambió cada queja frente al período anterior (sin datos antes, no hay tendencia)
export function topicTrends(now: Dashboard, before: Dashboard | null): Record<string, number> {
  if (!before?.answered) return {};
  return Object.fromEntries(now.topics.map((t) => [t.name, share(now, t.name) - share(before, t.name)]));
}

// Encuestas respondidas que mencionan un tema, las más recientes primero
export function topicCases(surveys: SurveyRow[], topic: string) {
  return surveys
    .filter((s) => s.respondedAt && s.analysis && effectiveTopics(s.analysis).includes(topic))
    .sort((a, b) => b.respondedAt!.getTime() - a.respondedAt!.getTime())
    .map((s) => ({
      id: s.id,
      date: s.respondedAt!,
      product: s.product.name,
      deliveryScore: s.deliveryScore,
      productScore: s.productScore,
      grave: s.analysis!.severity === "HIGH",
      quote: s.analysis!.customerQuote,
      summary: s.analysis!.summary,
    }));
}
