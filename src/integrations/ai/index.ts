import type { Config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { MockAIProvider } from "./mock";
import type { AIProvider } from "./types";

export function createAIProvider(config: Config): AIProvider {
  if (config.AI_PROVIDER === "mock") return new MockAIProvider();
  throw new AppError(`Proveedor de IA no disponible: ${config.AI_PROVIDER}`);
}
