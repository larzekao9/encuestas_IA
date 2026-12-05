"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loginController } from "@/controllers/auth.controller";
import { getContainer, sessionSecret } from "@/lib/container";
import { createToken, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/session";
import { guard, type ActionState } from "./guard";

export async function login(_: ActionState, data: FormData): Promise<ActionState> {
  let userId = "";
  const state = await guard(async () => {
    userId = await loginController(Object.fromEntries(data), getContainer().users);
  });
  if (state.error) return state;
  (await cookies()).set(SESSION_COOKIE, createToken(userId, sessionSecret()), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_SECONDS,
    path: "/",
  });
  redirect("/pedidos");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
