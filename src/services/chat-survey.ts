// Preguntas de la encuesta cuando se hace dentro del chat
export type ScoreField = "deliveryScore" | "productScore" | "recommendScore";

const LABELS = ["1 - Muy mal", "2 - Mal", "3 - Regular", "4 - Bien", "5 - Excelente"];

export const choicesFor = (surveyId: string, field: ScoreField) =>
  LABELS.map((title, i) => ({ id: `${field}:${surveyId}:${i + 1}`, title }));

export const DELIVERY_QUESTION = "¿Cómo fue la entrega?";
export const RECOMMEND_QUESTION =
  "Del 0 al 10, ¿qué tanto recomendaría PROANI? Responda solo con el número.";
export const COMMENT_QUESTION = "¿Quiere dejarnos un comentario? Escríbalo, o responda *no*.";

export function nextField(scores: Record<ScoreField, number | null>): ScoreField | "comment" {
  return (["deliveryScore", "productScore", "recommendScore"] as const).find((f) => scores[f] === null) ?? "comment";
}

// null si la respuesta no es una nota válida para esa pregunta
export function parseScore(field: ScoreField, text: string, choiceId?: string): number | null {
  if (choiceId && !choiceId.startsWith(`${field}:`)) return null; // lista de otra pregunta
  const raw = choiceId ? choiceId.split(":").at(-1)! : text.trim().match(/^(\d{1,2})\b/)?.[1];
  if (raw === undefined) return null;
  const value = Number(raw);
  const [min, max] = field === "recommendScore" ? [0, 10] : [1, 5];
  return value >= min && value <= max ? value : null;
}

export const isNoComment = (text: string) => /^\s*(no|ninguno|nada|no gracias)[.!\s]*$/i.test(text);
