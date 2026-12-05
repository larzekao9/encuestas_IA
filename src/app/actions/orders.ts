"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/app/auth";
import { changeStatusController, createOrderController } from "@/controllers/order.controller";
import { getContainer } from "@/lib/container";
import { guard, type ActionState } from "./guard";

export async function createOrder(_: ActionState, data: FormData): Promise<ActionState> {
  await requireUser();
  const state = await guard(async () => {
    await createOrderController(data, getContainer().orders);
  });
  if (state.error) return state;
  revalidatePath("/pedidos");
  redirect("/pedidos");
}

export async function changeStatus(_: ActionState, data: FormData): Promise<ActionState> {
  await requireUser();
  const state = await guard(() =>
    changeStatusController(data.get("orderId"), data.get("status"), getContainer().orders),
  );
  revalidatePath("/pedidos");
  return state;
}
