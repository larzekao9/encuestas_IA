import { z } from "zod";

// Una variable vacía en .env cuenta como no definida
const optional = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());
const withDefault = (value: string) =>
  z.preprocess((v) => (v === "" ? undefined : v), z.string().default(value));

const schema = z.object({
  DATABASE_URL: z.string().min(1, "Falta DATABASE_URL"),
  SESSION_SECRET: optional,
  AI_PROVIDER: z.enum(["anthropic", "ollama", "mock"]).default("anthropic"),
  AI_MODEL: withDefault("claude-haiku-5-5"),
  ANTHROPIC_API_KEY: optional,
  OLLAMA_URL: withDefault("http://localhost:11434"),
  OLLAMA_MODEL: withDefault("qwen3:8b"),
  WHATSAPP_PROVIDER: z.enum(["mock", "kapso"]).default("mock"),
  KAPSO_API_KEY: optional,
  KAPSO_WORKFLOW_ID: optional,
  KAPSO_PHONE_NUMBER_ID: optional,
  KAPSO_WEBHOOK_SECRET: optional,
  // Encuesta como formulario de WhatsApp (Flow): id del Flow en Meta; sin él, la encuesta va por chat
  KAPSO_FLOW_ID: optional,
  KAPSO_FLOW_MODE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["published", "draft"]).default("published")),
  // Clave que debe enviar el sistema de entregas (DMS) en la cabecera x-api-key; sin ella la entrada está cerrada
  INTEGRATION_API_KEY: optional,
  SURVEY_EXPIRY_HOURS: z.coerce.number().int().positive().default(48),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const detail = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Configuración inválida. ${detail.join("; ")}`);
  }
  return result.data;
}
