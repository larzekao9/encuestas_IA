import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { AnalysisModel } from "@/models/analysis.model";
import { TOPICS } from "@/services/survey-rules";

const form = z.object({
  surveyId: z.string().min(1),
  topics: z.array(z.enum(TOPICS)),
  restore: z.string().optional(),
});

export async function correctTopicsController(data: FormData, analyses: AnalysisModel) {
  const parsed = form.safeParse({
    surveyId: data.get("surveyId"),
    topics: data.getAll("topics"),
    restore: data.get("restore") ?? undefined,
  });
  if (!parsed.success) throw new ValidationError("Temas no válidos");
  const { surveyId, topics, restore } = parsed.data;
  await analyses.correctTopics(surveyId, restore ? null : [...new Set(topics)]);
  return restore ? "Se volvió a los temas de la IA." : "Corrección guardada.";
}
