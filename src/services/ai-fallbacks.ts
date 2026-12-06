// Textos y clasificación de respaldo cuando la IA no responde bien
import type { AnalysisInput, FollowUpInput, QuestionInput, ReportInput } from "@/integrations/ai/types";
import { detectGrave, detectTopics, hasLowScore, MAX_FOLLOW_UPS } from "./survey-rules";

export const templateQuestion = ({ productName }: QuestionInput) => ({
  pregunta: `¿Cómo le fue con ${productName}?`,
});

export function heuristicAnalysis(input: AnalysisInput) {
  const topics = detectTopics(input.customerText);
  const grave = detectGrave(input.customerText).length > 0;
  const low = hasLowScore(input, input.lowScore) || !!input.extra?.some((a) => a.bad);
  const negative = grave || low || topics.length > 0;
  const good = input.productScore >= 4 && input.deliveryScore >= 4;
  return {
    sentimiento: negative ? "negativo" : good ? "positivo" : "neutro",
    temas: topics.length ? topics : negative ? ["otro"] : [],
    gravedad: grave ? "alta" : negative ? "media" : "baja",
    requiereSeguimiento: negative,
    citaCliente: input.customerText.slice(0, 300),
    resumen: topics.length
      ? `Reporta ${topics.join(", ")}.`
      : negative
        ? "Calificación baja sin motivo detallado."
        : "Experiencia sin problemas.",
  } as const;
}

export function templateFollowUp({ asked, productName, transcript, serious }: FollowUpInput) {
  const done = asked >= MAX_FOLLOW_UPS;
  if (serious && !done) {
    const mensaje = asked === 0
      ? "Lamentamos mucho lo ocurrido. ¿Desde cuándo pasa y a cuántos animales afecta?"
      : "Gracias. ¿Qué señales notó en los animales?";
    return { mensaje, completado: false, derivar: false };
  }
  const message =
    asked === 0 && transcript.some((m) => m.author === "cliente")
      ? "Gracias por su comentario. ¿Podría darnos un poco más de detalle?"
      : asked === 0
      ? `Lamentamos que algo no haya salido bien. ¿Podría contarnos qué pasó con su pedido de ${productName}?`
      : "Gracias. ¿Hay algún otro detalle que debamos saber?";
  return { mensaje: done ? "Gracias por contarnos." : message, completado: done, derivar: false };
}

export const templateCriterion = ({ topic }: { topic: string }) => ({
  pregunta: `¿Cómo calificaría ${topic.toLowerCase()}?`.slice(0, 200),
  opciones: ["Mal", "Regular", "Bien"],
});

export const templateReport = ({ figures }: ReportInput) => ({
  resumen: figures.join(" "),
  hallazgos: [] as string[],
  recomendaciones: ["Revisar las alertas abiertas y contactar a los clientes con notas bajas."],
});
