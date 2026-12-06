import type { Prisma, SurveyStatus } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

const detail = {
  order: { include: { customer: true } },
  product: { include: { category: true, question: true } },
  messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  analysis: true,
  alert: true,
} satisfies Prisma.SurveyInclude;

export type SurveyDetail = Prisma.SurveyGetPayload<{ include: typeof detail }>;

const isDuplicate = (error: unknown) => (error as { code?: string }).code === "P2002";

export function createSurveyModel(db: Db) {
  return {
    findDetail: (id: string) => db.survey.findUnique({ where: { id }, include: detail }),
    findByOrder: (orderId: string) => db.survey.findUnique({ where: { orderId } }),

    // null si el pedido ya tenía encuesta (dos clics a la vez)
    async create(data: Prisma.SurveyUncheckedCreateInput) {
      try {
        return await db.survey.create({ data });
      } catch (error) {
        if (isDuplicate(error)) return null;
        throw error;
      }
    },

    // Cambia el estado solo si sigue siendo el esperado
    async transition(id: string, from: SurveyStatus, data: Prisma.SurveyUncheckedUpdateManyInput) {
      const { count } = await db.survey.updateMany({ where: { id, status: from }, data });
      return count === 1;
    },

    // La encuesta del mensaje: la indicada por la lista, o la activa más reciente
    async findLatestByPhone(phone: string, surveyId?: string) {
      const where = { order: { customer: { phone } } };
      const select = { id: true, status: true };
      if (surveyId) {
        const chosen = await db.survey.findFirst({ where: { ...where, id: surveyId }, select });
        if (chosen) return chosen;
      }
      return (
        (await db.survey.findFirst({
          where: { ...where, status: { in: ["SENT", "FOLLOW_UP"] } },
          orderBy: { createdAt: "desc" },
          select,
        })) ?? db.survey.findFirst({ where, orderBy: { createdAt: "desc" }, select })
      );
    },

    // false si esa nota ya estaba puesta
    async fillScore(id: string, field: "deliveryScore" | "productScore" | "recommendScore", value: number) {
      const { count } = await db.survey.updateMany({
        where: { id, status: "SENT", [field]: null },
        data: { [field]: value },
      });
      return count === 1;
    },

    update: (id: string, data: Prisma.SurveyUncheckedUpdateInput) =>
      db.survey.update({ where: { id }, data }),

    // false si otra respuesta se guardó entre medio
    async saveAnswers(id: string, seenAt: Date, data: Pick<Prisma.SurveyUncheckedUpdateManyInput, "extraAnswers" | "otherProducts">) {
      const { count } = await db.survey.updateMany({ where: { id, status: "SENT", updatedAt: seenAt }, data });
      return count === 1;
    },

    findForm: () => db.surveyTemplate.findUnique({ where: { id: 1 } }),
    saveForm: (content: Prisma.InputJsonValue) =>
      db.surveyTemplate.upsert({ where: { id: 1 }, create: { id: 1, content }, update: { content } }),

    // false si el mensaje externo ya estaba guardado
    async addMessage(data: Prisma.MessageUncheckedCreateInput) {
      try {
        await db.message.create({ data });
        return true;
      } catch (error) {
        if (isDuplicate(error)) return false;
        throw error;
      }
    },

    saveAnalysis: (surveyId: string, data: Omit<Prisma.AnalysisUncheckedCreateInput, "surveyId">) =>
      db.analysis.upsert({ where: { surveyId }, create: { surveyId, ...data }, update: data }),

    openAlert: (surveyId: string, reason: string, handoffAt: Date | null) =>
      db.alert.upsert({
        where: { surveyId },
        create: { surveyId, reason, handoffAt },
        update: handoffAt ? { handoffAt, reason } : { reason },
      }),

    listConversations: () =>
      db.survey.findMany({
        include: { order: { include: { customer: true } }, product: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),

    async expire(now: Date) {
      await db.survey.updateMany({
        where: { status: "SENT", expiresAt: { lt: now } },
        data: { status: "EXPIRED" },
      });
      // Repreguntas sin contestar: la encuesta ya tiene respuestas, se cierra
      await db.survey.updateMany({
        where: { status: "FOLLOW_UP", expiresAt: { lt: now } },
        data: { status: "COMPLETED", completedAt: now },
      });
    },

    findQuestion: (productId: string) => db.productQuestion.findUnique({ where: { productId } }),
    saveQuestion: (productId: string, question: string, guideHash: string) =>
      db.productQuestion.upsert({
        where: { productId },
        create: { productId, question, guideHash },
        update: { question, guideHash },
      }),
  };
}

export type SurveyModel = ReturnType<typeof createSurveyModel>;
