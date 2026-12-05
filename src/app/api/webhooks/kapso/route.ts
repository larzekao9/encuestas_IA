import { after } from "next/server";
import { kapsoWebhookController } from "@/controllers/webhook.controller";
import { getContainer } from "@/lib/container";
import { AppError } from "@/lib/errors";

export async function POST(request: Request) {
  const { config, surveys, webhookEvents } = getContainer();
  try {
    const work = await kapsoWebhookController(await request.text(), request.headers, {
      secret: config.KAPSO_WEBHOOK_SECRET,
      phoneNumberId: config.KAPSO_PHONE_NUMBER_ID,
      events: webhookEvents,
      surveys,
    });
    // Se responde de inmediato: la IA puede tardar más que el límite de Kapso
    if (work) after(work);
    return new Response("OK");
  } catch (error) {
    const status = error instanceof AppError ? error.status : 500;
    return new Response(status === 500 ? "Error" : (error as Error).message, { status });
  }
}
