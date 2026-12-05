import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { SimulatorListView } from "@/views/simulator-view";

export default async function Page() {
  await requireUser();
  const { surveys } = getContainer();
  await surveys.expireStale();
  return <SimulatorListView surveys={await surveys.list()} />;
}
