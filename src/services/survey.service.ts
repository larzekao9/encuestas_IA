import type { AnalysisInput } from "@/integrations/ai/types";
import type { WhatsAppProvider } from "@/integrations/whatsapp/types";
import { AppError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { OrderModel } from "@/models/order.model";
import type { SurveyDetail, SurveyModel } from "@/models/survey.model";
import type { AiService, SurveyAnalysis } from "./ai.service";
import { choicesFor, COMMENT_QUESTION, DELIVERY_QUESTION, isNoComment, nextField, parseScore, RECOMMEND_QUESTION } from "./chat-survey";
import { detectGrave, hasLowScore, MAX_FOLLOW_UPS, type Scores } from "./survey-rules";

export const THANKS = "¡Gracias por su respuesta! Nos ayuda a mejorar.";
export const HANDOFF = "Gracias por avisarnos. Una persona de nuestro equipo se comunicará con usted.";

export type DispatchResult = "sent" | "already_sent" | "no_consent" | "failed";

interface Deps {
  surveys: SurveyModel;
  orders: OrderModel;
  ai: AiService;
  whatsapp: WhatsAppProvider;
  expiryHours: number;
  now?: () => Date;
}

const SENTIMENT = { positivo: "POSITIVE", neutro: "NEUTRAL", negativo: "NEGATIVE" } as const;
const SEVERITY = { baja: "LOW", media: "MEDIUM", alta: "HIGH" } as const;

const customerText = (survey: SurveyDetail) =>
  [survey.comment, ...survey.messages.filter((m) => m.externalId?.startsWith("reply:")).map((m) => m.body)]
    .filter(Boolean)
    .join("\n");

const scoresOf = (survey: SurveyDetail): Scores => ({
  deliveryScore: survey.deliveryScore!,
  productScore: survey.productScore!,
  recommendScore: survey.recommendScore!,
});

export function createSurveyService({ surveys, orders, ai, whatsapp, expiryHours, now = () => new Date() }: Deps) {
  async function load(id: string) {
    const survey = await surveys.findDetail(id);
    if (!survey) throw new AppError("La encuesta no existe", 404);
    return survey;
  }

  async function say(survey: SurveyDetail, author: "BOT" | "AI", body: string) {
    await whatsapp.sendText(survey.order.customer.phone, body);
    await surveys.addMessage({ surveyId: survey.id, direction: "OUTBOUND", author, body, createdAt: now() });
  }

  async function productQuestion(product: { id: string; name: string; category: { name: string; guide: string } }) {
    const hash = ai.guideHash(product.category.guide);
    const cached = await surveys.findQuestion(product.id);
    if (cached?.guideHash === hash) return cached.question;
    const { question, isFallback } = await ai.productQuestion({
      productName: product.name,
      category: product.category.name,
      guide: product.category.guide,
    });
    // El texto de respaldo no se guarda: la próxima vez se vuelve a intentar
    if (!isFallback) await surveys.saveQuestion(product.id, question, hash);
    return question;
  }

  async function send(surveyId: string): Promise<DispatchResult> {
    const survey = await load(surveyId);
    const { customer, code } = survey.order;
    const greeting = `Hola ${customer.name}. Su pedido ${code} (${survey.product.name}) fue entregado. ¿Nos ayuda con una encuesta de 1 minuto?`;
    const body = whatsapp.collectsByChat ? `${greeting}\n\n${DELIVERY_QUESTION}` : greeting;
    try {
      const sent = await whatsapp.sendInvitation(customer.phone, body, surveyId);
      if (whatsapp.collectsByChat) {
        await whatsapp.sendChoices(customer.phone, body, choicesFor(surveyId, "deliveryScore"));
      }
      const sentAt = now();
      await surveys.update(surveyId, {
        status: "SENT",
        sentAt,
        expiresAt: new Date(sentAt.getTime() + expiryHours * 3_600_000),
        kapsoExecutionId: sent.executionId,
        trackingId: sent.trackingId,
      });
      await surveys.addMessage({ surveyId, direction: "OUTBOUND", author: "BOT", createdAt: sentAt, body });
      return "sent";
    } catch (error) {
      logger.error("No se pudo enviar la encuesta", { surveyId, error: (error as Error).message });
      await surveys.update(surveyId, { status: "SEND_FAILED" });
      return "failed";
    }
  }

  // Envía la pregunta que falta; con invalid avisa que no se entendió la respuesta
  async function askNext(surveyId: string, invalid: boolean) {
    const survey = await load(surveyId);
    const field = nextField(survey);
    const question =
      field === "deliveryScore" ? DELIVERY_QUESTION
      : field === "productScore" ? survey.productQuestion!
      : field === "recommendScore" ? RECOMMEND_QUESTION
      : COMMENT_QUESTION;
    const body = invalid ? `No entendí su respuesta. ${question}` : question;
    if (field === "deliveryScore" || field === "productScore") {
      await whatsapp.sendChoices(survey.order.customer.phone, body, choicesFor(surveyId, field));
      await surveys.addMessage({ surveyId, direction: "OUTBOUND", author: "BOT", body, createdAt: now() });
    } else {
      await say(survey, "BOT", body);
    }
  }

  async function analyze(survey: SurveyDetail) {
    const input: AnalysisInput = {
      ...scoresOf(survey),
      productName: survey.product.name,
      customerText: customerText(survey),
    };
    const analysis = await ai.analyze(input);
    await surveys.saveAnalysis(survey.id, {
      sentiment: SENTIMENT[analysis.sentimiento],
      severity: SEVERITY[analysis.gravedad],
      topics: analysis.temas,
      requiresFollowUp: analysis.requiereSeguimiento,
      customerQuote: analysis.citaCliente,
      summary: analysis.resumen,
      provider: analysis.isFallback ? "respaldo" : ai.providerName,
      model: analysis.isFallback ? null : ai.model,
      isFallback: analysis.isFallback,
    });
    return analysis;
  }

  const alertReason = (analysis: SurveyAnalysis) =>
    analysis.temas.join(", ") || analysis.resumen;

  async function close(surveyId: string, handoffReason?: string) {
    const survey = await load(surveyId);
    const analysis = await analyze(survey);
    const handoff = handoffReason !== undefined || analysis.gravedad === "alta";
    if (handoff) {
      const reason = handoffReason || alertReason(analysis);
      await surveys.openAlert(surveyId, reason, now());
      await whatsapp.handoff(survey.kapsoExecutionId, reason);
      await say(survey, "BOT", HANDOFF);
    } else {
      await say(survey, "BOT", THANKS);
    }
    await surveys.update(surveyId, { status: "COMPLETED", completedAt: now() });
  }

  async function ask(surveyId: string) {
    const survey = await load(surveyId);
    return ai.followUp({
      ...scoresOf(survey),
      orderCode: survey.order.code,
      productName: survey.product.name,
      asked: survey.followUpCount,
      transcript: [
        ...(survey.comment ? [{ author: "cliente" as const, text: survey.comment }] : []),
        ...survey.messages
          .filter((m) => m.author === "AI" || m.externalId?.startsWith("reply:"))
          .map((m) => ({ author: m.author === "AI" ? ("asistente" as const) : ("cliente" as const), text: m.body })),
      ],
    });
  }

  const service = {
    // Una encuesta por pedido, solo si el cliente aceptó WhatsApp
    async dispatch(orderId: string): Promise<DispatchResult> {
      const order = await orders.findDetail(orderId);
      if (!order || order.status !== "DELIVERED") throw new ValidationError("El pedido no está entregado");
      if (!order.customer.whatsappOptIn) return "no_consent";
      if (order.survey) {
        // Repetir "Entregado" reintenta solo si el envío anterior falló
        const retry = await surveys.transition(order.survey.id, "SEND_FAILED", { status: "PENDING_SEND" });
        return retry ? send(order.survey.id) : "already_sent";
      }

      const primary = order.items.find((i) => i.isPrimary) ?? order.items[0];
      if (!primary) throw new ValidationError("El pedido no tiene productos");
      const survey = await surveys.create({
        orderId,
        productId: primary.productId,
        productQuestion: await productQuestion(primary.product),
        isDemo: order.isDemo,
        createdAt: now(),
      });
      return survey ? send(survey.id) : "already_sent";
    },

    async submitForm(surveyId: string, answer: Scores & { comment?: string }) {
      await surveys.expire(now());
      const claimed = await surveys.transition(surveyId, "SENT", {
        ...answer,
        status: "ANSWERED",
        respondedAt: now(),
      });
      if (!claimed) throw new ValidationError("Esta encuesta ya fue respondida o venció");

      await surveys.addMessage({
        surveyId,
        direction: "INBOUND",
        author: "CUSTOMER",
        createdAt: now(),
        body: [
          `Entrega: ${answer.deliveryScore}/5 · Producto: ${answer.productScore}/5 · Recomendación: ${answer.recommendScore}/10`,
          answer.comment,
        ].filter(Boolean).join("\n"),
      });

      // El análisis se guarda de inmediato: el dashboard ya ve la respuesta
      const analysis = await analyze(await load(surveyId));
      if (analysis.gravedad === "alta") return close(surveyId, alertReason(analysis));

      const needsFollowUp = hasLowScore(answer) || (!!answer.comment && analysis.requiereSeguimiento);
      if (!needsFollowUp) return close(surveyId);

      const next = await ask(surveyId);
      await say(await load(surveyId), "AI", next.mensaje);
      await surveys.update(surveyId, { status: "FOLLOW_UP", followUpCount: 1 });
    },

    async receiveMessage(surveyId: string, text: string, externalId: string) {
      await surveys.expire(now());
      const before = await load(surveyId);
      const isNew = await surveys.addMessage({
        surveyId,
        direction: "INBOUND",
        author: "CUSTOMER",
        body: text,
        externalId: `reply:${externalId}`,
        createdAt: now(),
      });
      if (!isNew) return; // mensaje repetido

      const grave = detectGrave(text);
      if (before.status !== "FOLLOW_UP") {
        // Mensaje fuera de la repregunta: solo importa si es grave
        if (grave.length) await surveys.openAlert(surveyId, grave.join(", "), now());
        return;
      }
      if (grave.length) return close(surveyId, grave.join(", "));
      if (before.followUpCount >= MAX_FOLLOW_UPS) return close(surveyId);

      const next = await ask(surveyId);
      if (next.derivar) return close(surveyId, "La IA indicó que debe atenderlo una persona");
      if (next.completado) return close(surveyId);
      await say(await load(surveyId), "AI", next.mensaje);
      await surveys.update(surveyId, { followUpCount: before.followUpCount + 1 });
    },

    expireStale: () => surveys.expire(now()),

    // Solo para el simulador: adelanta el vencimiento
    async forceExpire(surveyId: string) {
      await surveys.update(surveyId, { expiresAt: new Date(now().getTime() - 1000) });
      await surveys.expire(now());
    },

    // Mensaje que llega por WhatsApp: se busca a qué encuesta corresponde
    async handleIncoming(message: { phone: string; text: string; choiceId?: string; externalId: string }) {
      await surveys.expire(now());
      const found = await surveys.findLatestByPhone(message.phone, message.choiceId?.split(":")[1]);
      if (!found) return;
      if (found.status !== "SENT") return service.receiveMessage(found.id, message.text, message.externalId);

      const survey = await load(found.id);
      const isNew = await surveys.addMessage({
        surveyId: survey.id,
        direction: "INBOUND",
        author: "CUSTOMER",
        body: message.text,
        externalId: `chat:${message.externalId}`,
        createdAt: now(),
      });
      if (!isNew) return;
      // Un caso grave no espera a que termine la encuesta
      const grave = detectGrave(message.text);
      if (grave.length) await surveys.openAlert(survey.id, grave.join(", "), now());

      const field = nextField(survey);
      if (field === "comment") {
        return service.submitForm(survey.id, {
          deliveryScore: survey.deliveryScore!,
          productScore: survey.productScore!,
          recommendScore: survey.recommendScore!,
          comment: isNoComment(message.text) ? undefined : message.text.slice(0, 1000),
        });
      }

      const value = parseScore(field, message.text, message.choiceId);
      if (value !== null && !(await surveys.fillScore(survey.id, field, value))) return;
      await askNext(survey.id, value === null);
    },

    get: load,
    list: () => surveys.listConversations(),
  };
  return service;
}

export type SurveyService = ReturnType<typeof createSurveyService>;
