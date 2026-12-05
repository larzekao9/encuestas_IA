"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/app/auth";
import { replyController, submitFormController } from "@/controllers/survey.controller";
import { getContainer } from "@/lib/container";
import { ValidationError } from "@/lib/errors";
import { guard, type ActionState } from "./guard";

// Las acciones del simulador solo existen con WhatsApp simulado
function simulator() {
  const { config, surveys } = getContainer();
  if (config.WHATSAPP_PROVIDER !== "mock") throw new ValidationError("El simulador está desactivado");
  return surveys;
}

async function run(data: FormData, work: () => Promise<void>) {
  await requireUser();
  const state = await guard(work);
  revalidatePath(`/simulador/${data.get("surveyId")}`);
  return state;
}

export async function submitSurvey(_: ActionState, data: FormData) {
  return run(data, () => submitFormController(data, simulator()));
}

export async function sendReply(_: ActionState, data: FormData) {
  return run(data, () => replyController(data, simulator()));
}

export async function expireSurvey(_: ActionState, data: FormData) {
  return run(data, () => simulator().forceExpire(String(data.get("surveyId"))));
}
