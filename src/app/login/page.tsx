import { login } from "@/app/actions/auth";
import { LoginView } from "@/views/login-view";

export default function Page() {
  return <LoginView action={login} />;
}
