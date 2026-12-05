import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { AIProvider, AiTask } from "./types";

export class AnthropicProvider implements AIProvider {
  readonly name = "anthropic";
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    this.client = new Anthropic({ apiKey, timeout: 30_000, maxRetries: 1 });
  }

  async completeJson({ system, prompt, schema }: AiTask): Promise<unknown> {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 4000,
      system,
      messages: [{ role: "user", content: prompt }],
      output_config: { format: zodOutputFormat(schema) },
    });
    // Un rechazo o una respuesta cortada no traen el JSON completo
    if (response.stop_reason !== "end_turn") throw new Error(`Respuesta incompleta: ${response.stop_reason}`);
    const text = response.content.find((block) => block.type === "text");
    if (!text) throw new Error("Respuesta sin texto");
    return JSON.parse(text.text);
  }
}
