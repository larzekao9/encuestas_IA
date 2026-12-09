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

export function templateReport({ figures, facts }: ReportInput) {
  // Sin datos ordenados, solo las cifras
  if (!facts) {
    return {
      resumen: figures.join(" "),
      hallazgos: [] as string[],
      recomendaciones: ["Revisar las alertas abiertas y contactar a los clientes con notas bajas."],
    };
  }
  const { sent, answered, responseRate, satisfaction, deliverySatisfaction, productSatisfaction, nps, serious, best, worst, topTopic, change } = facts;
  const resumen = [
    `Se respondieron ${answered} de ${sent} encuestas${responseRate === null ? "" : ` (${responseRate} %)`}.`,
    // Con los datos separados se muestran por separado; si no, la cifra general
    deliverySatisfaction != null || productSatisfaction != null
      ? [
          deliverySatisfaction == null ? "" : `Satisfacción de entrega: ${deliverySatisfaction} %.`,
          productSatisfaction == null ? "" : `Satisfacción de producto: ${productSatisfaction} %.`,
        ].filter(Boolean).join(" ")
      : satisfaction === null ? "" : `Satisfacción: ${satisfaction} %.`,
    nps === null ? "" : `NPS: ${nps}.`,
  ].filter(Boolean).join(" ");
  const hallazgos = [
    ...(change ? [change] : []),
    ...(best ? [`Mejor producto: ${best.name}, nota ${best.value} de 5.`] : []),
    ...(worst ? [`Producto con la nota más baja: ${worst.name}, nota ${worst.value} de 5.`] : []),
    ...(topTopic ? [`Queja más repetida: "${topTopic.name}" (${topTopic.value} encuestas).`] : []),
    ...(serious ? [`Encuestas con gravedad alta según su análisis: ${serious}.`] : []),
  ];
  const recomendaciones = [
    ...(serious ? ["Revisar las alertas abiertas de casos graves y contactar a esos clientes."] : []),
    ...(worst && worst.value < 4 ? [`Revisar con el equipo qué falla en ${worst.name}.`] : []),
    ...(topTopic ? [`Atender la queja "${topTopic.name}", la más repetida.`] : []),
  ];
  return {
    resumen,
    hallazgos,
    recomendaciones: recomendaciones.length ? recomendaciones : ["Mantener el seguimiento de las encuestas."],
  };
}
