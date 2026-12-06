import { describe, expect, it } from "vitest";
import type { AIProvider } from "@/integrations/ai/types";
import { createAiService } from "@/services/ai.service";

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
