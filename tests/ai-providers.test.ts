import { afterEach, describe, expect, it, vi } from "vitest";
import { createAIProvider } from "@/integrations/ai";
import { loadConfig } from "@/lib/config";
import { createAiService } from "@/services/ai.service";

const config = (env: Record<string, string>) => loadConfig({ DATABASE_URL: "x", ...env });
const input = {
  deliveryScore: 5, productScore: 1, recommendScore: 2,
  productName: "SUPER POLLO", customerText: "La bolsa llegó rota",
};
const answer = (content: unknown) =>
  new Response(JSON.stringify({ message: { content: JSON.stringify(content) } }));

afterEach(() => vi.unstubAllGlobals());

describe("proveedor de IA según variables de entorno", () => {
  it.each(["mock", "ollama", "anthropic"])("crea %s", (name) => {
    expect(createAIProvider(config({ AI_PROVIDER: name })).name).toBe(name);
  });

  it("valida la salida de Ollama y descarta una cita inventada", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      answer({
        sentimiento: "negativo", temas: ["empaque dañado"], gravedad: "media",
        requiereSeguimiento: true, citaCliente: "algo que no dijo", resumen: "Bolsa rota.",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const analysis = await createAiService(createAIProvider(config({ AI_PROVIDER: "ollama" }))).analyze(input);
    expect(analysis).toMatchObject({ isFallback: false, citaCliente: "La bolsa llegó rota" });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).format.required).toContain("gravedad");
  });

  it("si Ollama no responde usa el respaldo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("sin conexión")));
    const analysis = await createAiService(createAIProvider(config({ AI_PROVIDER: "ollama" }))).analyze(input);
    expect(analysis.isFallback).toBe(true);
  });
});
