import { notFound } from "next/navigation";
import { expireSurvey, sendReply, submitSurvey } from "@/app/actions/surveys";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { SimulatorChatView } from "@/views/simulator-view";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { surveys, config } = getContainer();
  if (config.WHATSAPP_PROVIDER !== "mock") notFound();
  await surveys.expireStale();
  const survey = await surveys.get((await params).id);
  return <SimulatorChatView survey={survey} submitSurvey={submitSurvey} sendReply={sendReply} expireSurvey={expireSurvey} />;
}
