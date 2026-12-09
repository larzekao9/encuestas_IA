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
  // Criterios propios definidos por el administrador
  extra?: { question: string; label: string; bad: boolean }[];
  lowScore?: number;
}

export interface FollowUpInput extends Scores {
  orderCode: string;
  productName: string;
  transcript: { author: "cliente" | "asistente"; text: string }[];
  asked: number;
  // Primer criterio propio mal calificado
  badCriterion?: string;
  // Hay varios productos en el pedido: preguntar a cuál se refiere es válido
  severalProducts?: boolean;
  // Caso grave ya detectado: profundizar antes de que lo tome el equipo
  serious?: boolean;
}

// Lo más importante del período, calculado por el código (para el texto de respaldo)
export interface ReportFacts {
  sent: number;
  answered: number;
  responseRate: number | null;
  satisfaction: number | null;
  // Por separado, para que una mala entrega no se esconda detrás de un buen producto
  deliverySatisfaction?: number | null;
  productSatisfaction?: number | null;
  nps: number | null;
  serious: number;
  best?: { name: string; value: number };
  worst?: { name: string; value: number };
  topTopic?: { name: string; value: number };
  // Frase con el cambio frente al período anterior, si hay con qué comparar
  change?: string;
}

// Cifras ya calculadas por el código y frases de clientes, sin nombres ni teléfonos
export interface ReportInput {
  figures: string[];
  comments: string[];
  facts?: ReportFacts;
}

export type AiTask = { system: string; prompt: string; schema: z.ZodType } & (
  | { kind: "question"; input: QuestionInput }
  | { kind: "analysis"; input: AnalysisInput }
  | { kind: "followup"; input: FollowUpInput }
  | { kind: "criterion"; input: { topic: string } }
  | { kind: "report"; input: ReportInput }
);

export interface AIProvider {
  readonly name: string;
  readonly model: string | null;
  // Devuelve el JSON sin validar: la validación es del servicio
  completeJson(task: AiTask, signal?: AbortSignal): Promise<unknown>;
}
