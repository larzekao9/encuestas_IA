"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loginController } from "@/controllers/auth.controller";
import { getContainer, sessionSecret } from "@/lib/container";
import { createToken, EMAIL_COOKIE, REMEMBER_SECONDS, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/session";
import { guard, type ActionState } from "./guard";

export async function login(_: ActionState, data: FormData): Promise<ActionState> {
  let userId = "";
  const state = await guard(async () => {
    userId = await loginController(Object.fromEntries(data), getContainer().users);
  });
  if (state.error) return state;
  const remember = data.get("remember") === "on";
  const seconds = remember ? REMEMBER_SECONDS : SESSION_SECONDS;
  const store = await cookies();
  const options = {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  } as const;
  store.set(SESSION_COOKIE, createToken(userId, sessionSecret(), Date.now(), seconds), { ...options, maxAge: seconds });
  // Solo se recuerda el correo; la contraseña la guarda el navegador, nunca la aplicación
  if (remember) store.set(EMAIL_COOKIE, String(data.get("email")), { ...options, maxAge: REMEMBER_SECONDS });
  else store.delete(EMAIL_COOKIE);
  redirect("/pedidos");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
