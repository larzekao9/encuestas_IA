import { cookies } from "next/headers";
import { login } from "@/app/actions/auth";
import { EMAIL_COOKIE } from "@/lib/session";
import { LoginView } from "@/views/login-view";

export default async function Page() {
  const email = (await cookies()).get(EMAIL_COOKIE)?.value;
  return <LoginView action={login} email={email} />;
}
