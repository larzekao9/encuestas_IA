import { heuristicAnalysis, templateCriterion, templateFollowUp, templateQuestion } from "@/services/ai-fallbacks";
import type { AIProvider, AiTask } from "./types";

// Respuestas deterministas, sin red ni claves
export class MockAIProvider implements AIProvider {
  readonly name = "mock";
  readonly model = null;

  async completeJson(task: AiTask): Promise<unknown> {
    if (task.kind === "question") return templateQuestion(task.input);
    if (task.kind === "analysis") return heuristicAnalysis(task.input);
    if (task.kind === "report") return { interpretacion: "Revisa primero los casos graves y los puntos más flojos del período." };
    if (task.kind === "criterion") return templateCriterion(task.input);
    return templateFollowUp(task.input);
  }
}
