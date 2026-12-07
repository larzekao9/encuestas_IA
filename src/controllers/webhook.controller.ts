import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { WebhookModel } from "@/models/webhook.model";
import type { SurveyService } from "@/services/survey.service";

const reply = z.object({ id: z.string(), title: z.string() });

const item = z.object({
  phone_number_id: z.string().optional(),
  message: z.object({
    id: z.string(),
    type: z.string(),
    from: z.string().optional(),
    text: z.object({ body: z.string() }).optional(),
    interactive: z
      .object({
        list_reply: reply.optional(),
        button_reply: reply.optional(),
        // Respuesta de un formulario (Flow)
        nfm_reply: z.object({ response_json: z.string().optional() }).optional(),
      })
      .optional(),
    // Kapso entrega las respuestas del formulario ya interpretadas
    kapso: z.object({ flow_response: z.record(z.string(), z.unknown()).optional() }).optional(),
  }),
  conversation: z.object({ phone_number: z.string().optional() }).optional(),
});

const body = z.union([z.object({ batch: z.literal(true), data: z.array(item) }), item]);

export function verifySignature(raw: string, signature: string | null, secret: string) {
  if (!signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

type Message = z.infer<typeof item>["message"];

// Las respuestas del formulario, o null si el mensaje no es de un formulario
function flowAnswers(message: Message): Record<string, unknown> | null {
  if (message.kapso?.flow_response) return message.kapso.flow_response;
  const raw = message.interactive?.nfm_reply?.response_json;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

interface Deps {
  secret: string | undefined;
  phoneNumberId: string | undefined;
  events: WebhookModel;
  surveys: SurveyService;
}

// Verifica y registra. Devuelve el trabajo pendiente para hacerlo después de responder
export async function kapsoWebhookController(
  raw: string,
  headers: Headers,
  { secret, phoneNumberId, events, surveys }: Deps,
): Promise<(() => Promise<void>) | null> {
  if (!secret || !verifySignature(raw, headers.get("x-webhook-signature"), secret)) {
    throw new AppError("Firma no válida", 401);
  }
  const event = headers.get("x-webhook-event") ?? "desconocido";
  if (event !== "whatsapp.message.received") return null;

  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ValidationError("JSON no válido");
  }
  const parsed = body.safeParse(json);
  if (!parsed.success) throw new ValidationError("Formato de webhook no reconocido");

  const key = headers.get("x-idempotency-key") ?? createHash("sha256").update(raw).digest("hex");
  if (!(await events.register(key, event, json))) return null;

  const items = "batch" in parsed.data ? parsed.data.data : [parsed.data];
  return async () => {
    try {
      for (const { message, conversation, phone_number_id } of items) {
        if (phone_number_id && phone_number_id !== phoneNumberId) continue;
        const flow = flowAnswers(message);
        const flowPhone = (message.from ?? conversation?.phone_number)?.replace(/\D/g, "");
        if (flow) {
          if (flowPhone && typeof flow.flow_token === "string") {
            await surveys.handleFlowResponse({ phone: `+${flowPhone}`, token: flow.flow_token, answers: flow });
          }
          continue;
        }
        const choice = message.interactive?.list_reply ?? message.interactive?.button_reply;
        const text = message.text?.body ?? choice?.title;
        const phone = (message.from ?? conversation?.phone_number)?.replace(/\D/g, "");
        if (!text || !phone) continue;
        await surveys.handleIncoming({ phone: `+${phone}`, text, choiceId: choice?.id, externalId: message.id });
      }
      await events.finish(key);
    } catch (error) {
      logger.error("Fallo al procesar el webhook", { error: (error as Error).message });
      await events.finish(key, (error as Error).message);
    }
  };
}
