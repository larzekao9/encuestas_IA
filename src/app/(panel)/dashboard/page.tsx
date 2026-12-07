import { generateReport } from "@/app/actions/report";
import { requireUser } from "@/app/auth";
import { dashboardController } from "@/controllers/dashboard.controller";
import { getContainer } from "@/lib/container";
import { DashboardView } from "@/views/dashboard-view";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser();
  const { surveys, analytics, reports } = getContainer();
  await surveys.expireStale();
  return <DashboardView {...await dashboardController(await searchParams, analytics)} history={await reports.history()} generateReport={generateReport} />;
}
