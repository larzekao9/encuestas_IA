import { logout } from "@/app/actions/auth";
import { requireUser } from "@/app/auth";
import { PanelLayout } from "@/views/panel-layout";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return <PanelLayout userName={user.name} logout={logout}>{children}</PanelLayout>;
}
