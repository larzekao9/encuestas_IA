import { describe, expect, it } from "vitest";
import { computeDashboard, topicCases, topicTrends } from "@/services/dashboard.service";

type Surveys = Parameters<typeof computeDashboard>[0];
type Deliveries = Parameters<typeof computeDashboard>[1];

const survey = (delivery: number, product: number, recommend: number, topics: string[] = []) => ({
  respondedAt: new Date(),
  deliveryScore: delivery,
  productScore: product,
  recommendScore: recommend,
  product: { name: "A" },
  analysis: { sentiment: topics.length ? "NEGATIVE" : "POSITIVE", topics },
});

describe("cifras del dashboard", () => {
  it("calcula respuesta, satisfacción, NPS, ranking y temas", () => {
    const surveys = [
      survey(5, 5, 10),
      survey(4, 4, 8),
      survey(2, 3, 3, ["empaque dañado"]),
      { respondedAt: null, product: { name: "A" } },
    ] as unknown as Surveys;
    const deliveries = [
      { deliveryPerson: { name: "R" }, survey: { deliveryScore: 5 } },
      { deliveryPerson: { name: "R" }, survey: null },
    ] as unknown as Deliveries;

    expect(computeDashboard(surveys, deliveries)).toMatchObject({
      sent: 4,
      answered: 3,
      responseRate: 75,
      satisfaction: 67,
      deliverySatisfaction: 67, // 5, 4 y 2
      deliveryCount: 3,
      productSatisfaction: 67, // 5, 4 y 3
      productCount: 3,
      nps: 0,
      products: [{ name: "A", value: 4, count: 3 }],
      topics: [{ name: "empaque dañado", value: 1 }],
      drivers: [{ name: "R", deliveries: 2, deliveryAverage: 5 }],
    });
  });

  it("la entrega y el producto no se mezclan", () => {
    const surveys = [survey(1, 5, 9), survey(2, 5, 9)] as unknown as Surveys;
    expect(computeDashboard(surveys, [])).toMatchObject({ deliverySatisfaction: 0, productSatisfaction: 100 });
  });

  it("agrupa las notas por categoría", () => {
    const surveys = [
      { ...survey(5, 4, 9), productId: "p1", product: { name: "A", categoryId: "c1" } },
      { ...survey(5, 2, 9), productId: "p2", product: { name: "B", categoryId: "c1" } },
    ] as unknown as Surveys;
    expect(computeDashboard(surveys, []).categories).toEqual([{ id: "c1", value: 3, count: 2 }]);
  });

  it("sin datos no inventa cifras", () => {
    expect(computeDashboard([], [])).toMatchObject({ sent: 0, responseRate: null, satisfaction: null, nps: null });
  });

  it("calcula la tendencia de cada queja en puntos porcentuales", () => {
    const now = computeDashboard([survey(2, 2, 3, ["precio"]), survey(5, 5, 9)] as unknown as Surveys, []);
    const before = computeDashboard([survey(5, 5, 9), survey(5, 5, 9)] as unknown as Surveys, []);
    expect(topicTrends(now, before)).toEqual({ precio: 50 });
    expect(topicTrends(now, computeDashboard([], []))).toEqual({});
    expect(topicTrends(now, null)).toEqual({});
  });

  it("lista las encuestas de un tema, la más reciente primero", () => {
    const row = (id: string, day: number, topics: string[]) => ({
      id, respondedAt: new Date(2026, 11, day), product: { name: "A" },
      deliveryScore: 2, productScore: 3,
      analysis: { topics, severity: "LOW", customerQuote: "q", summary: "s" },
    });
    const surveys = [row("a", 1, ["precio"]), row("b", 5, ["precio"]), row("c", 3, ["otro"])] as unknown as Surveys;
    expect(topicCases(surveys, "precio").map((c) => c.id)).toEqual(["b", "a"]);
  });
});
