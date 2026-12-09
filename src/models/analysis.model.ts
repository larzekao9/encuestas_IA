import type { Db } from "@/lib/db";

export function createAnalysisModel(db: Db) {
  return {
    // topics null: se vuelve a lo que dijo la IA (los temas de la IA nunca se tocan)
    correctTopics: (surveyId: string, topics: string[] | null) =>
      db.analysis.update({
        where: { surveyId },
        data: topics ? { correctedTopics: topics, correctedAt: new Date() } : { correctedTopics: [], correctedAt: null },
      }),
  };
}

export type AnalysisModel = ReturnType<typeof createAnalysisModel>;
