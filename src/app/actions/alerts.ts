"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/app/auth";
import { updateAlertController } from "@/controllers/alert.controller";
import { getContainer } from "@/lib/container";
import { guard, type ActionState } from "./guard";

export async function updateAlert(_: ActionState, data: FormData) {
  await requireUser();
  const state = await guard(() => updateAlertController(data, getContainer().alerts));
  revalidatePath("/alertas");
  return state;
}
