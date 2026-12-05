import { logout } from "@/app/actions/auth";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { PanelLayout } from "@/views/panel-layout";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const simulator = getContainer().config.WHATSAPP_PROVIDER === "mock";
  return <PanelLayout userName={user.name} logout={logout} simulator={simulator}>{children}</PanelLayout>;
}
