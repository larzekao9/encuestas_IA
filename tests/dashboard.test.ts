import { describe, expect, it } from "vitest";
import { computeDashboard } from "@/services/dashboard.service";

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
      nps: 0,
      products: [{ name: "A", value: 4, count: 3 }],
      topics: [{ name: "empaque dañado", value: 1 }],
      drivers: [{ name: "R", deliveries: 2, deliveryAverage: 5 }],
    });
  });

  it("sin datos no inventa cifras", () => {
    expect(computeDashboard([], [])).toMatchObject({ sent: 0, responseRate: null, satisfaction: null, nps: null });
  });
});
