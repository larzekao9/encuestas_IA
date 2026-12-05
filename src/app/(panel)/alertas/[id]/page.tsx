import { notFound } from "next/navigation";
import { updateAlert } from "@/app/actions/alerts";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { AlertDetailView } from "@/views/alerts-view";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { alerts, users } = getContainer();
  const alert = await alerts.find((await params).id);
  if (!alert) notFound();
  return <AlertDetailView alert={alert} users={await users.list()} action={updateAlert} />;
}
