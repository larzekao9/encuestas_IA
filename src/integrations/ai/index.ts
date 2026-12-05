import type { Config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { AnthropicProvider } from "./anthropic";
import { MockAIProvider } from "./mock";
import { OllamaProvider } from "./ollama";
import type { AIProvider } from "./types";

export function createAIProvider(config: Config): AIProvider {
  switch (config.AI_PROVIDER) {
    case "mock":
      return new MockAIProvider();
    case "ollama":
      return new OllamaProvider(config.OLLAMA_URL, config.OLLAMA_MODEL);
    case "anthropic":
      // Sin clave, la demo sigue con los textos de respaldo
      if (!config.ANTHROPIC_API_KEY) {
        return {
          name: "anthropic",
          model: config.AI_MODEL,
          completeJson: async () => {
            throw new AppError("Falta ANTHROPIC_API_KEY");
          },
        };
      }
      return new AnthropicProvider(config.ANTHROPIC_API_KEY, config.AI_MODEL);
  }
}
