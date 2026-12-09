import { correctTopics } from "@/app/actions/analysis";
import { expireSurvey, sendReply, submitSurvey } from "@/app/actions/surveys";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { SimulatorChatView } from "@/views/simulator-view";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { surveys, config } = getContainer();
  await surveys.expireStale();
  const survey = await surveys.get((await params).id);
  return <SimulatorChatView readOnly={config.WHATSAPP_PROVIDER !== "mock"} survey={survey} submitSurvey={submitSurvey} sendReply={sendReply} expireSurvey={expireSurvey} correctTopics={correctTopics} />;
}
