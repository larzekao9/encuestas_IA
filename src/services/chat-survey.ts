// Preguntas de la encuesta cuando se hace dentro del chat
import type { ExtraAnswer, ProductRating, SurveyForm } from "./survey-form";

export type ScoreField = "deliveryScore" | "productScore" | "recommendScore";
const SCORE_FIELDS: ScoreField[] = ["deliveryScore", "productScore", "recommendScore"];

export interface Step {
  field: string; // nota fija, id de un criterio o "comment"
  question: string;
  titles?: string[]; // con opciones: se envía como lista
  min?: number;
  max?: number;
}

export const numbered = (labels: string[]) => labels.map((label, i) => `${i + 1} - ${label}`);

export const choicesFor = (surveyId: string, field: string, titles: string[]) =>
  titles.map((title, i) => ({ id: `${field}:${surveyId}:${i + 1}`, title }));

// La primera pregunta sin responder
export function nextStep(
  form: SurveyForm,
  scores: Record<ScoreField, number | null>,
  answers: ExtraAnswer[],
  productQuestion: string,
  others: ProductRating[] = [],
): Step {
  const pending = SCORE_FIELDS.find((f) => scores[f] === null);
  if (pending === "deliveryScore") {
    return { field: pending, question: form.delivery.text, titles: numbered(form.delivery.options), min: 1, max: 5 };
  }
  if (pending === "productScore") {
    return { field: pending, question: productQuestion, titles: numbered(form.product.options), min: 1, max: 5 };
  }
  const other = others.find((p) => p.score === null);
  if (other) {
    return { field: `p_${other.productId}`, question: other.question, titles: numbered(form.product.options), min: 1, max: 5 };
  }
  if (pending === "recommendScore") return { field: pending, question: form.recommend.text, min: 0, max: 10 };

  const criterion = form.criteria.find((c) => !answers.some((a) => a.id === c.id));
  if (criterion) {
    return { field: criterion.id, question: criterion.text, titles: criterion.options, min: 1, max: criterion.options.length };
  }
  return { field: "comment", question: form.comment.text };
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[.!\s]+$/, "").trim();

// null si la respuesta no es válida para esa pregunta
export function parseAnswer(step: Step, text: string, choiceId?: string): number | null {
  if (choiceId && !choiceId.startsWith(`${step.field}:`)) return null; // lista de otra pregunta
  const isCriterion = step.field.startsWith("c_");
  // En criterios propios se puede escribir la opción tal cual ("Sí", "Bueno")
  if (!choiceId && isCriterion) {
    const index = step.titles!.findIndex((t) => normalize(t) === normalize(text));
    if (index >= 0) return index + 1;
  }
  const raw = choiceId ? choiceId.split(":").at(-1)! : text.trim().match(/^(\d{1,2})(?!\d)[\s\p{L}.,!-]*$/u)?.[1];
  if (raw === undefined) return null;
  const value = Number(raw);
  return value >= step.min! && value <= step.max! ? value : null;
}

export const isNoComment = (text: string) => /^\s*(no|ninguno|nada|no gracias)[.!\s]*$/i.test(text);
