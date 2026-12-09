import { describe, expect, it } from "vitest";
import type { AIProvider } from "@/integrations/ai/types";
import { MockAIProvider } from "@/integrations/ai/mock";
import { createAiService } from "@/services/ai.service";
import { templateReport } from "@/services/ai-fallbacks";
import { createReportService, pickComments, previousPeriod } from "@/services/report.service";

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
    expect(report.hallazgos).toContain("Encuestas con gravedad alta según su análisis: 1.");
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

describe("mejor y peor producto del reporte", () => {
  const answered = (name: string, score: number) =>
    ({
      respondedAt: new Date("2026-12-05"), sentAt: new Date("2026-12-05"), deliveryScore: 4, productScore: score, recommendScore: 9,
      productId: name, product: { name, categoryId: "c" }, otherProducts: null,
      analysis: { sentiment: "POSITIVE", severity: "LOW", topics: [], customerQuote: "", summary: "ok" },
    }) as never;

  async function factsFor(surveys: unknown[]) {
    let facts: { best?: unknown; worst?: unknown } | undefined;
    const service = createReportService({
      analytics: { surveys: async () => surveys, deliveries: async () => [] } as never,
      ai: { report: async (input: { facts?: typeof facts }) => ((facts = input.facts), { resumen: "r", hallazgos: [], recomendaciones: [], isFallback: false }) } as never,
      saved: { save: async () => ({ id: "r1" }), recent: async () => [] } as never,
    });
    await service.generate({});
    return facts!;
  }

  it("no destaca productos con menos de 3 respuestas", async () => {
    const facts = await factsFor([answered("A", 5), answered("B", 1), answered("B", 2)]);
    expect(facts.best).toBeUndefined();
    expect(facts.worst).toBeUndefined();
  });

  it("destaca el mejor y el peor cuando hay respuestas suficientes", async () => {
    const rows = [...Array(3).fill(0).map(() => answered("A", 5)), ...Array(3).fill(0).map(() => answered("B", 2)), answered("C", 5)];
    const facts = await factsFor(rows);
    expect(facts.best).toMatchObject({ name: "A" });
    expect(facts.worst).toMatchObject({ name: "B" });
  });
});

describe("interpretación de la IA en el reporte", () => {
  const figures = [
    "Encuestas enviadas: 20. Respondidas: 15 (75 %).",
    "Producto SUPER POLLO: nota 2.5 de 5 (respuestas: 3).",
    "Producto KTITO CACHORRO: nota 2.8 de 5 (respuestas: 4).",
    'Queja "rechazo del alimento": 6 (encuestas).',
  ];
  const comments = ["SUPER POLLO: tuve alergia, los pollos se murieron"];
  const facts = {
    sent: 20, answered: 15, responseRate: 75, satisfaction: 20, nps: -60, serious: 8,
    best: { name: "KTITO ADULTO", value: 3.3 }, worst: { name: "KTITO CACHORRO", value: 2.8 },
    topTopic: { name: "rechazo del alimento", value: 6 },
  };
  const say = (text: string) =>
    createAiService({ name: "falso", model: null, completeJson: async () => ({ interpretacion: text }) }).report({ figures, comments, facts });

  it("los hechos los pone el código, aunque la IA falle", async () => {
    const report = await say("La entrega y la aceptación del alimento son lo más flojo del período.");
    expect(report.isFallback).toBe(false);
    expect(report.interpretacion).toContain("entrega");
    expect(report.hallazgos).toEqual(expect.arrayContaining([expect.stringContaining("KTITO CACHORRO")]));
  });

  it.each([
    ["con números", "La satisfacción es del 33 % y hay problemas."],
    ["nombrando un producto", "KTITO CACHORRO es el que peor está en el período."],
    ["diciendo cuál queja es la principal", "La queja principal es el rechazo del alimento."],
    ["con una causa de salud que los datos no dicen", "Hay casos de intoxicación que conviene revisar con cuidado."],
  ])("descarta la interpretación %s y deja solo los datos", async (_caso, text) => {
    const report = await say(text);
    expect(report.isFallback).toBe(true);
    expect(report.interpretacion).toBeUndefined();
    expect(report.hallazgos.length).toBeGreaterThan(0);
  });

  it("acepta hablar de alergias si algún cliente las nombró", async () => {
    expect((await say("Hay reclamos de salud de las mascotas, como alergias, que conviene atender primero.")).isFallback).toBe(false);
  });

  it("en el segundo intento le dice a la IA por qué se rechazó el primero", async () => {
    const prompts: string[] = [];
    const provider = {
      name: "falso", model: null,
      completeJson: async (task: { prompt: string }) => (prompts.push(task.prompt), { interpretacion: prompts.length === 1 ? "Subió a 95 %." : "La entrega es lo más flojo." }),
    };
    const report = await createAiService(provider as never).report({ figures, comments, facts });
    expect(report.isFallback).toBe(false);
    expect(prompts[0]).not.toContain("rechazada");
    expect(prompts[1]).toContain("Tu respuesta anterior fue rechazada");
    expect(prompts[1]).toContain("Usaste números");
  });
});
