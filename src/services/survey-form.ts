// Lo que el administrador puede editar de la encuesta, con sus límites de WhatsApp
import { z } from "zod";

const text = (max: number, label: string) =>
  z.string().trim().min(1, `${label}: no puede quedar vacío`).max(max, `${label}: máximo ${max} caracteres`);

// Entrega y producto: siempre 5 opciones (nota 1 a 5). Se envían como "1 - texto"
const scale = (label: string) => z.array(text(20, label)).length(5, `${label}: son 5 opciones`);

export const criterionSchema = z.object({
  id: z.string().regex(/^c_[a-z0-9]{4,20}$/),
  text: text(200, "Pregunta del criterio"),
  // De peor a mejor
  options: z
    .array(text(24, "Opción"))
    .min(2, "Cada criterio necesita al menos 2 opciones")
    .max(10, "Cada criterio admite hasta 10 opciones")
    .refine((o) => new Set(o.map((v) => v.toLowerCase())).size === o.length, "Hay opciones repetidas"),
  // Las primeras N opciones se consideran malas y generan repregunta (0: ninguna)
  badUpTo: z.number().int().min(0).max(9),
});

export const surveyFormSchema = z.object({
  greeting: text(600, "Saludo"),
  delivery: z.object({ text: text(200, "Pregunta de entrega"), options: scale("Opciones de entrega") }),
  // Vacío: la IA redacta la pregunta según la categoría del producto
  product: z.object({ text: z.string().trim().max(200), options: scale("Opciones de producto") }),
  recommend: z.object({ text: text(300, "Pregunta de recomendación") }),
  criteria: z.array(criterionSchema).max(8, "Máximo 8 criterios propios"),
  comment: z.object({ text: text(300, "Pregunta de comentario") }),
  thanks: text(500, "Mensaje de gracias"),
  handoff: text(500, "Mensaje de derivación"),
  // Nota de entrega o producto igual o menor a esta: se pregunta qué pasó
  lowScore: z.number().int().min(1).max(4),
});

export type SurveyForm = z.infer<typeof surveyFormSchema>;
export type Criterion = SurveyForm["criteria"][number];

export interface ExtraAnswer {
  id: string;
  question: string;
  value: number; // posición de la opción, desde 1
  label: string;
  bad: boolean;
}

// Producto adicional del pedido (el principal usa productScore)
export interface ProductRating {
  productId: string;
  categoryId: string;
  name: string;
  question: string;
  score: number | null;
}

export const readProducts = (stored: unknown): ProductRating[] => (Array.isArray(stored) ? (stored as ProductRating[]) : []);

export const productNames = (survey: { product: { name: string }; otherProducts: unknown }) =>
  [survey.product.name, ...readProducts(survey.otherProducts).map((p) => p.name)].join(", ");

// Todos los productos calificados, el principal primero
export const productScores = (survey: { product: { name: string }; productScore: number | null; otherProducts: unknown }) => [
  { name: survey.product.name, score: survey.productScore },
  ...readProducts(survey.otherProducts).map(({ name, score }) => ({ name, score })),
];

const LABELS = ["Muy mal", "Mal", "Regular", "Bien", "Excelente"];

export const DEFAULT_FORM: SurveyForm = {
  greeting: "Hola {cliente}. Su pedido {pedido} ({producto}) fue entregado. ¿Nos ayuda con una encuesta de 1 minuto?",
  delivery: { text: "¿Cómo fue la entrega?", options: LABELS },
  product: { text: "", options: LABELS },
  recommend: { text: "Del 0 al 10, ¿qué tanto recomendaría PROANI? Responda solo con el número." },
  criteria: [],
  comment: { text: "¿Quiere dejarnos un comentario? Escríbalo, o responda *no*." },
  thanks: "¡Gracias por su respuesta! Nos ayuda a mejorar.",
  handoff: "Gracias por avisarnos. Una persona de nuestro equipo se comunicará con usted.",
  lowScore: 3,
};

// Encuestas anteriores no tienen copia del formulario: usan el original
export function readForm(stored: unknown): SurveyForm {
  const parsed = surveyFormSchema.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_FORM;
}

export const readAnswers = (stored: unknown): ExtraAnswer[] => (Array.isArray(stored) ? (stored as ExtraAnswer[]) : []);

export const fillPlaceholders = (template: string, values: Record<"cliente" | "pedido" | "producto", string>) =>
  template.replace(/\{(cliente|pedido|producto)\}/g, (_, key: keyof typeof values) => values[key]);

export const answerFor = (criterion: Criterion, value: number): ExtraAnswer => ({
  id: criterion.id,
  question: criterion.text,
  value,
  label: criterion.options[value - 1],
  bad: value <= criterion.badUpTo,
});
