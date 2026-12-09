"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/app/auth";
import { correctTopicsController } from "@/controllers/analysis.controller";
import { getContainer } from "@/lib/container";
import { guard } from "./guard";
import type { ActionState } from "./guard";

export async function correctTopics(_: ActionState, data: FormData) {
  await requireUser();
  const state = await guard(() => correctTopicsController(data, getContainer().analyses));
  revalidatePath(`/simulador/${data.get("surveyId")}`);
  revalidatePath("/dashboard");
  return state;
}
