import { describe, expect, it } from "vitest";
import type { AIProvider } from "@/integrations/ai/types";
import { MockAIProvider } from "@/integrations/ai/mock";
import { createAiService } from "@/services/ai.service";
import { templateReport } from "@/services/ai-fallbacks";
import { createReportService, pickComments, previousPeriod } from "@/services/report.service";

const input = { figures: ["Respondidas: 4 (67 %)."], comments: [] };
const answering = (resumen: string): AIProvider => ({
  name: "falso",
  model: null,
  completeJson: async () => ({ resumen, hallazgos: [], recomendaciones: [] }),
});

describe("reporte con IA", () => {
  it("acepta cifras que están en los datos", async () => {
    const report = await createAiService(answering("Respondieron 4 clientes, el 67 %.")).report(input);
    expect(report.isFallback).toBe(false);
  });

  it("descarta un reporte con cifras inventadas", async () => {
    const report = await createAiService(answering("La satisfacción es del 95 %.")).report(input);
    expect(report).toMatchObject({ isFallback: true, resumen: "Respondidas: 4 (67 %)." });
  });
});

const figures = [
  "Encuestas enviadas: 5. Respondidas: 5 (100 %).",
  "Producto POLLO: nota 4.2 de 5 (respuestas: 3).",
  "Producto CERDO: nota 2.5 de 5 (respuestas: 2).",
];
const withFigures = (resumen: string, hallazgos: string[] = []) =>
  createAiService({ name: "falso", model: null, completeJson: async () => ({ resumen, hallazgos, recomendaciones: [] }) }).report({ figures, comments: [] });

describe("cifras por producto", () => {
  it("acepta la nota de cada producto en su frase", async () => {
    const report = await withFigures("Resumen.", ["POLLO tiene nota 4,2 de 5.", "CERDO tiene nota 2,5 de 5."]);
    expect(report.isFallback).toBe(false);
  });

  it("descarta la nota de otro producto", async () => {
    const report = await withFigures("Resumen.", ["POLLO tiene nota 2,5 de 5."]);
    expect(report.isFallback).toBe(true);
  });
});

describe("período anterior", () => {
  it("es el tramo inmediato de la misma duración", () => {
    const from = new Date("2026-12-08T00:00:00Z");
    const to = new Date("2026-12-14T23:59:59.999Z");
    const prev = previousPeriod({ from, to })!;
    expect(prev.to!.getTime()).toBe(from.getTime() - 1);
    expect(prev.from!.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("sin las dos fechas no hay con qué comparar", () => {
    expect(previousPeriod({ from: new Date() })).toBeNull();
    expect(previousPeriod({})).toBeNull();
  });
});

describe("comentarios del reporte", () => {
  const row = (quote: string, severity: string, sentiment: string, at: number) =>
    ({ respondedAt: new Date(at), product: { name: "P" }, otherProducts: null, analysis: { customerQuote: quote, summary: "", severity, sentiment } }) as never;

  it("primero los graves, luego las quejas, luego lo reciente", () => {
    const picked = pickComments(
      [row("bien viejo", "LOW", "POSITIVE", 1), row("bien nuevo", "LOW", "POSITIVE", 5), row("queja", "MEDIUM", "NEGATIVE", 2), row("grave", "HIGH", "NEGATIVE", 0)],
      3,
    );
    expect(picked.map((c) => c.replace("P: ", ""))).toEqual(["grave", "queja", "bien nuevo"]);
  });
});

describe("reporte de respaldo", () => {
  it("ordena lo importante cuando hay datos", () => {
    const report = templateReport({
      figures: [],
      comments: [],
      facts: {
        sent: 5, answered: 4, responseRate: 80, satisfaction: 60, nps: 10, serious: 1,
        best: { name: "POLLO", value: 4.5 }, worst: { name: "CERDO", value: 2.5 },
        topTopic: { name: "demora en la entrega", value: 3 }, change: "Frente al período anterior: respondidas 2 → 4.",
      },
    });
    expect(report.resumen).toContain("4 de 5");
    expect(report.hallazgos).toEqual(expect.arrayContaining([expect.stringContaining("POLLO"), expect.stringContaining("CERDO"), expect.stringContaining("demora")]));
    expect(report.recomendaciones.join(" ")).toContain("alertas");
  });
});

describe("generar y guardar", () => {
  const survey = (satisfaction: number, at: string) =>
    ({
      respondedAt: new Date(at), sentAt: new Date(at), deliveryScore: satisfaction, productScore: satisfaction, recommendScore: 9,
      productId: "p", product: { name: "POLLO", categoryId: "c" }, otherProducts: null,
      analysis: { sentiment: "POSITIVE", severity: "LOW", topics: [], customerQuote: "", summary: "Todo bien" },
    }) as never;

  it("guarda el reporte con su comparación", async () => {
    const saved: unknown[] = [];
    const analytics = {
      surveys: async ({ from }: { from?: Date }) => [survey(from!.getTime() > Date.parse("2026-12-07") ? 5 : 3, from!.toISOString())],
      deliveries: async () => [],
    } as never;
    const service = createReportService({
      analytics,
      ai: createAiService(new MockAIProvider()),
      saved: { save: async (data: object) => (saved.push(data), { id: "r1" }), recent: async () => [] } as never,
    });
    const report = await service.generate(
      { from: new Date("2026-12-08T00:00:00Z"), to: new Date("2026-12-14T23:59:59.999Z") },
      { desde: "2026-12-08", hasta: "2026-12-14" },
    );
    expect(report.id).toBe("r1");
    expect(report.figures.join("\n")).toContain("Frente al período anterior");
    expect(saved).toHaveLength(1);
  });
});
