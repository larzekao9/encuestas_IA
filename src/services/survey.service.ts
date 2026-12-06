import type { AnalysisInput } from "@/integrations/ai/types";
import type { WhatsAppProvider } from "@/integrations/whatsapp/types";
import { AppError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { OrderModel } from "@/models/order.model";
import type { SurveyDetail, SurveyModel } from "@/models/survey.model";
import type { AiService, SurveyAnalysis } from "./ai.service";
import { choicesFor, isNoComment, nextStep, numbered, parseAnswer, type ScoreField } from "./chat-survey";
import { answerFor, DEFAULT_FORM, fillPlaceholders, readAnswers, readForm } from "./survey-form";
import { detectGrave, hasLowScore, MAX_FOLLOW_UPS, type Scores } from "./survey-rules";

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

const stepOf = (survey: SurveyDetail) =>
  nextStep(readForm(survey.form), survey, readAnswers(survey.extraAnswers), survey.productQuestion!);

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
    const form = readForm(survey.form);
    const greeting = fillPlaceholders(form.greeting, { cliente: customer.name, pedido: code, producto: survey.product.name });
    const body = whatsapp.collectsByChat ? `${greeting}\n\n${form.delivery.text}` : greeting;
    try {
      const sent = await whatsapp.sendInvitation(customer.phone, body, surveyId);
      if (whatsapp.collectsByChat) {
        await whatsapp.sendChoices(customer.phone, body, choicesFor(surveyId, "deliveryScore", numbered(form.delivery.options)));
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
    const { field, question, titles } = stepOf(survey);
    const body = invalid ? `No entendí su respuesta. ${question}` : question;
    if (titles) {
      await whatsapp.sendChoices(survey.order.customer.phone, body, choicesFor(surveyId, field, titles));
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
      extra: readAnswers(survey.extraAnswers),
      lowScore: readForm(survey.form).lowScore,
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
      await say(survey, "BOT", readForm(survey.form).handoff);
    } else {
      await say(survey, "BOT", readForm(survey.form).thanks);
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
      badCriterion: readAnswers(survey.extraAnswers).find((a) => a.bad)?.question,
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
      const stored = await surveys.findForm();
      const form = stored ? readForm(stored.content) : DEFAULT_FORM;
      const survey = await surveys.create({
        orderId,
        productId: primary.productId,
        form,
        // Si el administrador escribió la pregunta, se usa la suya; si no, la IA
        productQuestion: form.product.text
          ? fillPlaceholders(form.product.text, { cliente: order.customer.name, pedido: order.code, producto: primary.product.name })
          : await productQuestion(primary.product),
        isDemo: order.isDemo,
        createdAt: now(),
      });
      return survey ? send(survey.id) : "already_sent";
    },

    // extra: respuesta (posición desde 1) de cada criterio propio; en el chat ya están guardadas
    async submitForm(surveyId: string, answer: Scores & { comment?: string }, extra?: Record<string, number>) {
      await surveys.expire(now());
      const before = await load(surveyId);
      const form = readForm(before.form);
      const answers = extra
        ? form.criteria.map((c) => {
            const value = extra[c.id];
            if (!Number.isInteger(value) || value < 1 || value > c.options.length) {
              throw new ValidationError(`Falta responder: ${c.text}`);
            }
            return answerFor(c, value);
          })
        : readAnswers(before.extraAnswers);
      const { deliveryScore, productScore, recommendScore, comment } = answer;
      const claimed = await surveys.transition(surveyId, "SENT", {
        deliveryScore,
        productScore,
        recommendScore,
        comment,
        extraAnswers: answers.map((a) => ({ ...a })),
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
          ...answers.map((a) => `${a.question} ${a.label}`),
          answer.comment,
        ].filter(Boolean).join("\n"),
      });

      // El análisis se guarda de inmediato: el dashboard ya ve la respuesta
      const analysis = await analyze(await load(surveyId));
      if (analysis.gravedad === "alta") return close(surveyId, alertReason(analysis));

      const needsFollowUp = hasLowScore(answer, form.lowScore) || answers.some((a) => a.bad) || (!!answer.comment && analysis.requiereSeguimiento);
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

      const step = stepOf(survey);
      if (step.field === "comment") {
        return service.submitForm(survey.id, {
          ...scoresOf(survey),
          comment: isNoComment(message.text) ? undefined : message.text.slice(0, 1000),
        });
      }

      const value = parseAnswer(step, message.text, message.choiceId);
      if (value !== null) {
        const criterion = readForm(survey.form).criteria.find((c) => c.id === step.field);
        const saved = criterion
          ? await surveys.saveAnswers(
              survey.id,
              survey.updatedAt,
              [...readAnswers(survey.extraAnswers), answerFor(criterion, value)].map((a) => ({ ...a })),
            )
          : await surveys.fillScore(survey.id, step.field as ScoreField, value);
        if (!saved) return;
      }
      await askNext(survey.id, value === null);
    },

    get: load,
    list: () => surveys.listConversations(),
  };
  return service;
}

export type SurveyService = ReturnType<typeof createSurveyService>;
