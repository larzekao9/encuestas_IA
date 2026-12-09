// Reglas fijas de la encuesta. No dependen de la IA.
export const MAX_FOLLOW_UPS = 2;

export const TOPICS = [
  "demora en la entrega",
  "empaque dañado",
  "cantidad incorrecta",
  "rechazo del alimento",
  "producto contaminado",
  "producto vencido",
  "animales enfermos o muertos",
  "atención al cliente",
  "precio",
  "otro",
] as const;
export type Topic = (typeof TOPICS)[number];

export interface Scores {
  deliveryScore: number;
  productScore: number;
  recommendScore: number;
}

export const hasLowScore = (s: Scores, limit = 3) =>
  s.deliveryScore <= limit || s.productScore <= limit || s.recommendScore <= 3;

export const GRAVE_TOPICS: readonly string[] = [
  "animales enfermos o muertos",
  "producto vencido",
  "producto contaminado",
];

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const GRAVE: [RegExp, Topic][] = [
  [/\b(muri\w*|muert\w*|se (me )?mueren|mortandad|enferm\w*|diarrea|vomit\w*|alergi\w*|estreni\w*|estrenid\w*|ronchas?|intoxic\w*|envenen\w*)/, "animales enfermos o muertos"],
  [/\b(vencid\w*|caducad\w*)/, "producto vencido"],
  [/\b(contaminad\w*|moho\w*|hongos?|gusanos?|gorgojos?|podrid\w*|pudri\w*|pudre\w*|ranci[oa]\w*)/, "producto contaminado"],
];
const NEGATION = /\b(no|sin|ningun\w*|nada de|ni)\s+(\w+\s+){0,2}$/;

// Red de seguridad: detecta casos graves aunque la IA falle
export function detectGrave(text: string): Topic[] {
  const clean = normalize(text);
  return GRAVE.filter(([pattern]) =>
    [...clean.matchAll(new RegExp(pattern, "g"))].some(
      (match) => !NEGATION.test(clean.slice(0, match.index)),
    ),
  ).map(([, topic]) => topic);
}

const KEYWORDS: [RegExp, Topic][] = [
  [/(tarde|demor|retras|no llego)/, "demora en la entrega"],
  [/(rot[ao]|abiert[ao]|mojad|danad)/, "empaque dañado"],
  [/(falt|incomplet|equivocad)/, "cantidad incorrecta"],
  [/(no (lo |la )?(quiere|come)|rechaz|no les gust|no le gust)/, "rechazo del alimento"],
  [/(atencion|grosero|trato)/, "atención al cliente"],
  [/(caro|precio)/, "precio"],
];

export function detectTopics(text: string): Topic[] {
  const clean = normalize(text);
  return [...detectGrave(text), ...KEYWORDS.filter(([p]) => p.test(clean)).map(([, t]) => t)];
}

// Los temas que cuentan: los corregidos por una persona, si los hay, y si no los de la IA
export const effectiveTopics = (a: { topics: string[]; correctedTopics: string[]; correctedAt: Date | null }): string[] =>
  a.correctedAt ? a.correctedTopics : a.topics;
