import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getContainer, sessionSecret } from "@/lib/container";
import { readToken, SESSION_COOKIE } from "@/lib/session";

// Se llama en cada página y en cada acción que toque datos de clientes
export async function requireUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = token ? readToken(token, sessionSecret()) : null;
  const user = userId ? await getContainer().users.findById(userId) : null;
  if (!user) redirect("/login");
  return user;
}
