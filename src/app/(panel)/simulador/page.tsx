import { notFound } from "next/navigation";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { SimulatorListView } from "@/views/simulator-view";

export default async function Page() {
  await requireUser();
  const { surveys, config } = getContainer();
  if (config.WHATSAPP_PROVIDER !== "mock") notFound();
  await surveys.expireStale();
  return <SimulatorListView surveys={await surveys.list()} />;
}
