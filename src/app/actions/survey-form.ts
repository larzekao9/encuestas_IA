"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/app/auth";
import { saveSurveyFormController, suggestCriterionController } from "@/controllers/survey-form.controller";
import { getContainer } from "@/lib/container";
import { guard } from "./guard";

export async function saveSurveyForm(content: string) {
  await requireUser();
  const state = await guard(() => saveSurveyFormController(content, getContainer().surveyForm));
  revalidatePath("/encuesta");
  return state;
}

export async function suggestCriterion(topic: string) {
  await requireUser();
  let suggestion: { text: string; options: string[]; isFallback: boolean } | undefined;
  const state = await guard(async () => {
    suggestion = await suggestCriterionController(topic, getContainer().surveyForm);
  });
  return { ...state, suggestion };
}
