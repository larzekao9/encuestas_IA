import type { AnalysisInput } from "@/integrations/ai/types";
import type { WhatsAppProvider } from "@/integrations/whatsapp/types";
import { AppError, ValidationError } from "@/lib/errors";
import { orderLabel } from "@/lib/order-code";
import { logger } from "@/lib/logger";
import type { OrderModel } from "@/models/order.model";
import type { SurveyDetail, SurveyModel } from "@/models/survey.model";
import type { AiService, SurveyAnalysis } from "./ai.service";
import { choicesFor, isNoComment, nextStep, numbered, parseAnswer, type ScoreField } from "./chat-survey";
import { answerFor, DEFAULT_FORM, fillPlaceholders, productNames, productScores, readAnswers, readForm, readProducts, type ProductRating } from "./survey-form";
import { buildFlowData, FLOW_FIRST_SCREEN, fitsFlow, parseFlowAnswers } from "./survey-flow";
import { detectGrave, detectTopics, hasLowScore, MAX_FOLLOW_UPS, type Scores } from "./survey-rules";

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
  nextStep(readForm(survey.form), survey, readAnswers(survey.extraAnswers), survey.productQuestion!, readProducts(survey.otherProducts));

// El producto con la nota más baja: de ese se habla en la repregunta
const worstProduct = (survey: SurveyDetail) =>
  productScores(survey).reduce((worst, p) => (p.score! < worst.score! ? p : worst)) as { name: string; score: number };

const ratingLines = (survey: SurveyDetail) => {
  if (!readProducts(survey.otherProducts).length) return [];
  const { lowScore } = readForm(survey.form);
  return productScores(survey).map((p) => ({ question: `Nota de ${p.name}:`, label: `${p.score} de 5`, bad: p.score! <= lowScore }));
};

// Comentario negativo en un pedido de varios productos sin saber de cuál habla
function unclearProduct(survey: SurveyDetail) {
  const names = productScores(survey).map((p) => p.name);
  const comment = (survey.comment ?? "").toLowerCase();
  const { lowScore } = readForm(survey.form);
  return (
    names.length > 1 &&
    comment !== "" &&
    worstProduct(survey).score > lowScore &&
    !names.some((n) => comment.includes(n.toLowerCase())) &&
    !detectTopics(comment).some((t) => ["demora en la entrega", "atención al cliente"].includes(t))
  );
}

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
    const { customer, number } = survey.order;
    const form = readForm(survey.form);
    const greeting = fillPlaceholders(form.greeting, { cliente: customer.name, pedido: orderLabel(number), producto: productNames(survey) });
    // Con formulario, las preguntas van dentro de él; si no cabe en el formulario, sigue por chat
    const byFlow = whatsapp.supportsFlow && fitsFlow(survey, form);
    const chatBody = whatsapp.collectsByChat ? `${greeting}\n\n${form.delivery.text}` : greeting;
    let body = byFlow ? greeting : chatBody;
    try {
      const sent = await whatsapp.sendInvitation(customer.phone, body, surveyId);
      let flowSent = false;
      if (byFlow) {
        try {
          await whatsapp.sendFlow(customer.phone, {
            body,
            cta: "Responder encuesta",
            token: surveyId,
            screen: FLOW_FIRST_SCREEN,
            data: buildFlowData(survey, form),
          });
          flowSent = true;
        } catch (error) {
          // Si el formulario no se puede enviar, la encuesta no se pierde: sigue por chat
          logger.warn("No se pudo enviar el formulario; la encuesta sigue por chat", { surveyId, error: (error as Error).message });
          body = chatBody;
        }
      }
      if (!flowSent && whatsapp.collectsByChat) {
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

  // Envía la pregunta que falta; con invalid explica quién escribe y cómo responder
  async function askNext(surveyId: string, invalid: boolean) {
    const survey = await load(surveyId);
    const { field, question, titles, min, max } = stepOf(survey);
    const how = titles
      ? `toque *Elegir respuesta* o escriba un número del ${min} al ${max}`
      : `escriba solo un número del ${min} al ${max}`;
    const body = invalid
      ? `No entendí su respuesta. Soy el asistente de PROANI y esta es una encuesta sobre su pedido ${orderLabel(survey.order.number)}. Para responder, ${how}.\n\n${question}`
      : question;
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
      productName: productNames(survey),
      productScore: worstProduct(survey).score,
      customerText: customerText(survey),
      extra: [...ratingLines(survey), ...readAnswers(survey.extraAnswers)],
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
      provider: analysis.scoresOnly ? "reglas sobre las notas" : analysis.isFallback ? "respaldo" : ai.providerName,
      model: analysis.isFallback || analysis.scoresOnly ? null : ai.model,
      isFallback: analysis.isFallback,
    });
    return analysis;
  }

  const alertReason = (analysis: SurveyAnalysis) =>
    analysis.temas.join(", ") || analysis.resumen;

  // Con una alerta abierta (caso grave) o a pedido de la IA, pasa al equipo
  // known: análisis ya hecho con el mismo texto del cliente (no se paga la IA dos veces)
  async function close(surveyId: string, handoffReason?: string, known?: SurveyAnalysis) {
    const survey = await load(surveyId);
    const analysis = known ?? (await analyze(survey));
    const handoff = handoffReason !== undefined || analysis.gravedad === "alta" || !!survey.alert;
    if (handoff) {
      const reason =
        handoffReason || (analysis.gravedad === "alta" ? alertReason(analysis) : survey.alert!.reason);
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
    const serious = !!survey.alert;
    // La entrega fue lo peor y el comentario no la explica: se pregunta por ella primero
    if (
      !serious &&
      survey.followUpCount === 0 &&
      survey.deliveryScore! <= readForm(survey.form).lowScore &&
      survey.deliveryScore! <= worstProduct(survey).score &&
      !detectTopics(survey.comment ?? "").some((t) => ["demora en la entrega", "empaque dañado", "cantidad incorrecta"].includes(t))
    ) {
      return { mensaje: `¿Qué pasó con la entrega de su pedido ${orderLabel(survey.order.number)}?`, completado: false, derivar: false };
    }
    if (!serious && survey.followUpCount === 0 && unclearProduct(survey)) {
      const names = productScores(survey).map((p) => p.name);
      return { mensaje: `¿Sobre cuál producto es su comentario: ${names.slice(0, -1).join(", ")} o ${names.at(-1)}?`, completado: false, derivar: false };
    }
    const worst = worstProduct(survey);
    const said = survey.messages.filter((m) => m.externalId?.startsWith("reply:")).map((m) => m.body).concat(survey.comment ?? "").join(" ").toLowerCase();
    // Ya se habló de la entrega: si un producto también salió mal y nadie lo nombró, se pregunta por él
    if (!serious && survey.followUpCount === 1 && worst.score <= readForm(survey.form).lowScore && !said.includes(worst.name.toLowerCase())) {
      return {
        mensaje: `Y sobre ${worst.name}, que calificó con ${worst.score} de 5, ¿qué pasó?`,
        completado: false,
        derivar: false,
      };
    }
    return ai.followUp({
      ...scoresOf(survey),
      serious,
      orderCode: orderLabel(survey.order.number),
      productName: worst.name,
      productScore: worst.score,
      severalProducts: readProducts(survey.otherProducts).length > 0,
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
      const others = order.items.filter((i) => i !== primary);
      // Con varios productos, cada pregunta tiene que decir de cuál habla
      const questionFor = async (product: (typeof primary)["product"]) => {
        const question = form.product.text
          ? fillPlaceholders(form.product.text, { cliente: order.customer.name, pedido: orderLabel(order.number), producto: product.name })
          : await productQuestion(product);
        return !others.length || question.includes(product.name) ? question : `${product.name}: ${question}`;
      };
      // Cada pregunta puede pedirle a la IA: se generan todas a la vez
      const [primaryQuestion, otherProducts] = await Promise.all([
        questionFor(primary.product),
        Promise.all(
          others.map(
            async ({ product }): Promise<ProductRating> => ({
              productId: product.id,
              categoryId: product.categoryId,
              name: product.name,
              question: await questionFor(product),
              score: null,
            }),
          ),
        ),
      ]);
      const survey = await surveys.create({
        orderId,
        productId: primary.productId,
        form,
        // Si el administrador escribió la pregunta, se usa la suya; si no, la IA
        productQuestion: primaryQuestion,
        otherProducts: otherProducts.map((p) => ({ ...p })),
        isDemo: order.isDemo,
        createdAt: now(),
      });
      return survey ? send(survey.id) : "already_sent";
    },

    // extra: nota de cada producto adicional (p_id) y criterio propio; en el chat ya están guardadas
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
      const otherProducts = readProducts(before.otherProducts).map((p) => {
        if (!extra) return p;
        const score = extra[`p_${p.productId}`];
        if (!Number.isInteger(score) || score < 1 || score > 5) throw new ValidationError(`Falta la nota de ${p.name}`);
        return { ...p, score };
      });
      const { deliveryScore, productScore, recommendScore, comment } = answer;
      const claimed = await surveys.transition(surveyId, "SENT", {
        deliveryScore,
        productScore,
        recommendScore,
        comment,
        extraAnswers: answers.map((a) => ({ ...a })),
        otherProducts: otherProducts.map((p) => ({ ...p })),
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
          `Entrega: ${answer.deliveryScore}/5 · ${
            otherProducts.length
              ? productScores({ ...before, productScore: answer.productScore, otherProducts }).map((p) => `${p.name}: ${p.score}/5`).join(" · ")
              : `Producto: ${answer.productScore}/5`
          } · Recomendación: ${answer.recommendScore}/10`,
          ...answers.map((a) => `${a.question} ${a.label}`),
          answer.comment,
        ].filter(Boolean).join("\n"),
      });

      // El análisis se guarda de inmediato: el dashboard ya ve la respuesta
      const analysis = await analyze(await load(surveyId));
      // Caso grave: el equipo ve la alerta ya, y la IA profundiza antes de cerrar
      if (analysis.gravedad === "alta") await surveys.openAlert(surveyId, alertReason(analysis), null);
      const serious = !!(await load(surveyId)).alert;

      const needsFollowUp = serious || hasLowScore(answer, form.lowScore) || otherProducts.some((p) => p.score! <= form.lowScore) || answers.some((a) => a.bad) || (!!answer.comment && analysis.requiereSeguimiento);
      if (!needsFollowUp) return close(surveyId, undefined, analysis);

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
      if (grave.length) await surveys.openAlert(surveyId, grave.join(", "), null);
      if (before.followUpCount >= MAX_FOLLOW_UPS) return close(surveyId);

      const serious = grave.length > 0 || !!before.alert;
      const next = await ask(surveyId);
      if (!serious && next.derivar) return close(surveyId, "La IA indicó que debe atenderlo una persona");
      if (!serious && next.completado) return close(surveyId);
      await say(await load(surveyId), "AI", next.mensaje);
      await surveys.update(surveyId, { followUpCount: before.followUpCount + 1 });
    },

    expireStale: () => surveys.expire(now()),

    // Solo para el simulador: adelanta el vencimiento
    async forceExpire(surveyId: string) {
      await surveys.update(surveyId, { expiresAt: new Date(now().getTime() - 1000) });
      await surveys.expire(now());
    },

    // El cliente envió el formulario (Flow): el token es la encuesta y debe ser de ese teléfono
    async handleFlowResponse({ phone, token, answers }: { phone: string; token: string; answers: Record<string, unknown> }) {
      await surveys.expire(now());
      const survey = await surveys.findDetail(token);
      if (!survey || survey.order.customer.phone !== phone) {
        logger.warn("Formulario de una encuesta que no corresponde a ese teléfono");
        return;
      }
      if (survey.status !== "SENT") return; // ya respondida o vencida
      const { scores, comment, extra } = parseFlowAnswers(survey, readForm(survey.form), answers);
      return service.submitForm(survey.id, { ...scores, comment }, extra);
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
      if (value !== null && step.field.startsWith("p_")) {
        const rated = readProducts(survey.otherProducts).map((p) => ({ ...p, score: `p_${p.productId}` === step.field ? value : p.score }));
        if (!(await surveys.saveAnswers(survey.id, survey.updatedAt, { otherProducts: rated }))) return;
      } else if (value !== null) {
        const criterion = readForm(survey.form).criteria.find((c) => c.id === step.field);
        const saved = criterion
          ? await surveys.saveAnswers(
              survey.id,
              survey.updatedAt,
              { extraAnswers: [...readAnswers(survey.extraAnswers), answerFor(criterion, value)].map((a) => ({ ...a })) },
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
