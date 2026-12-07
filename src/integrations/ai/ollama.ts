import { z } from "zod";
import type { AIProvider, AiTask } from "./types";

export class OllamaProvider implements AIProvider {
  readonly name = "ollama";

  constructor(
    private readonly url: string,
    readonly model: string,
  ) {}

  async completeJson({ system, prompt, schema }: AiTask, signal?: AbortSignal): Promise<unknown> {
    const response = await fetch(new URL("/api/chat", this.url), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
      body: JSON.stringify({
        model: this.model,
        stream: false,
        think: false,
        format: z.toJSONSchema(schema),
        options: { temperature: 0 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!response.ok) throw new Error(`Ollama respondió ${response.status}`);
    const body = (await response.json()) as { message: { content: string } };
    return JSON.parse(body.message.content);
  }
}
