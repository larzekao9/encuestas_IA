import { describe, expect, it } from "vitest";
import { loadConfig } from "@/lib/config";

describe("loadConfig", () => {
  it("usa los valores por defecto, también con variables vacías", () => {
    const config = loadConfig({ DATABASE_URL: "postgresql://x", AI_MODEL: "" });
    expect(config).toMatchObject({
      AI_PROVIDER: "anthropic",
      AI_MODEL: "claude-haiku-5-5",
      WHATSAPP_PROVIDER: "mock",
      SURVEY_EXPIRY_HOURS: 48,
    });
  });

  it("rechaza un proveedor desconocido", () => {
    expect(() => loadConfig({ DATABASE_URL: "x", AI_PROVIDER: "otro" })).toThrow("AI_PROVIDER");
  });
});
