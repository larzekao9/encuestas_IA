import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import { surveyFormSchema } from "@/services/survey-form";
import type { SurveyFormService } from "@/services/survey-form.service";

export async function saveSurveyFormController(content: unknown, service: SurveyFormService) {
  let data: unknown;
  try {
    data = JSON.parse(String(content));
  } catch {
    throw new ValidationError("Solicitud no válida");
  }
  const parsed = surveyFormSchema.safeParse(data);
  if (!parsed.success) throw new ValidationError([...new Set(parsed.error.issues.map((i) => i.message))].join(". "));
  await service.save(parsed.data);
  return "Encuesta guardada. Se usará en los próximos pedidos entregados.";
}

const topic = z.string().trim().min(3).max(120);

export function suggestCriterionController(value: unknown, service: SurveyFormService) {
  const parsed = topic.safeParse(value);
  if (!parsed.success) throw new ValidationError("Escriba qué quiere evaluar (entre 3 y 120 letras)");
  return service.suggestCriterion(parsed.data);
}
