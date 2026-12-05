import type { z } from "zod";
import type { Scores } from "@/services/survey-rules";

export interface QuestionInput {
  productName: string;
  category: string;
  guide: string;
}

export interface AnalysisInput extends Scores {
  productName: string;
  customerText: string;
}

export interface FollowUpInput extends Scores {
  orderCode: string;
  productName: string;
  transcript: { author: "cliente" | "asistente"; text: string }[];
  asked: number;
}

export type AiTask = { system: string; prompt: string; schema: z.ZodType } & (
  | { kind: "question"; input: QuestionInput }
  | { kind: "analysis"; input: AnalysisInput }
  | { kind: "followup"; input: FollowUpInput }
);

export interface AIProvider {
  readonly name: string;
  readonly model: string | null;
  // Devuelve el JSON sin validar: la validación es del servicio
  completeJson(task: AiTask): Promise<unknown>;
}
