import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { SurveyService } from "@/services/survey.service";

const score = (min: number, max: number, label: string) =>
  z.string({ error: `Falta la nota de ${label}` }).transform(Number).pipe(z.number().int().min(min).max(max));

const answer = z.object({
  surveyId: z.string().min(1),
  deliveryScore: score(1, 5, "entrega"),
  productScore: score(1, 5, "producto"),
  recommendScore: score(0, 10, "recomendación"),
  comment: z.string().trim().max(1000).transform((v) => v || undefined).optional(),
});

export async function submitFormController(data: FormData, surveys: SurveyService) {
  const parsed = answer.safeParse(Object.fromEntries(data));
  if (!parsed.success) throw new ValidationError(parsed.error.issues.map((i) => i.message).join(". "));
  const { surveyId, ...values } = parsed.data;
  const extra = Object.fromEntries(
    [...data].filter(([name]) => name.startsWith("c_") || name.startsWith("p_")).map(([name, value]) => [name, Number(value)]),
  );
  await surveys.submitForm(surveyId, values, extra);
}

const reply = z.object({ surveyId: z.string().min(1), text: z.string().trim().min(1, "Escriba un mensaje").max(1000) });

export async function replyController(data: FormData, surveys: SurveyService) {
  const parsed = reply.safeParse(Object.fromEntries(data));
  if (!parsed.success) throw new ValidationError(parsed.error.issues.map((i) => i.message).join(". "));
  await surveys.receiveMessage(parsed.data.surveyId, parsed.data.text, randomUUID());
}
