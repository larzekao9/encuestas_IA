import { z } from "zod";
import { AppError } from "@/lib/errors";
import { verifyPassword } from "@/lib/password";
import type { createUserModel } from "@/models/user.model";

const credentials = z.object({ email: z.email(), password: z.string().min(1).max(200) });

export async function loginController(input: unknown, users: ReturnType<typeof createUserModel>) {
  const parsed = credentials.safeParse(input);
  const user = parsed.success ? await users.findByEmail(parsed.data.email.toLowerCase()) : null;
  if (!parsed.success || !user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    throw new AppError("Correo o contraseña incorrectos", 401);
  }
  return user.id;
}
