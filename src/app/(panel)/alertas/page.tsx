import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { AlertsView } from "@/views/alerts-view";

export default async function Page() {
  await requireUser();
  return <AlertsView alerts={await getContainer().alerts.list()} />;
}
