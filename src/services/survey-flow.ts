// Encuesta como WhatsApp Flow: el formulario es fijo (ver buildFlowJson) y cada envío le pasa
// los textos de esa encuesta. Aquí se arman esos datos y se leen las respuestas.
import { ValidationError } from "@/lib/errors";
import { readProducts, type SurveyForm } from "./survey-form";

export const FLOW_FIRST_SCREEN = "ENVIO";
export const FLOW_LAST_SCREEN = "CIERRE";
// Espacios del formulario: el producto principal + 3 más, y los criterios propios
export const FLOW_PRODUCT_SLOTS = 4;
export const FLOW_CRITERIA_SLOTS = 8;

interface FlowSurvey {
  productQuestion: string | null;
  otherProducts: unknown;
}

type Option = { id: string; title: string };
const options = (titles: string[]): Option[] => titles.map((title, i) => ({ id: String(i + 1), title }));
const stars = (labels: string[]) => options(labels.map((label, i) => `${"★".repeat(i + 1)} ${label}`));
// Un espacio sin usar igual necesita datos válidos
const UNUSED: Option[] = [{ id: "0", title: "-" }];

// Los textos del chat piden "responda solo con el número" o "responda no": en el formulario sobran
const forFlow = (text: string) =>
  text
    .replace(/\s*Responda solo con el número\.?/i, "")
    .replace(/\s*Escríbalo, o responda \*no\*\.?/i, "")
    .replace(/\*/g, "")
    .trim();

const recommendOptions: Option[] = Array.from({ length: 11 }, (_, i) => {
  const n = 10 - i;
  return { id: String(n), title: n === 10 ? "10 (lo recomendaría)" : n === 0 ? "0 (no lo recomendaría)" : String(n) };
});

// Un pedido con más productos o criterios de los que caben sigue por chat
export const fitsFlow = (survey: FlowSurvey, form: SurveyForm) =>
  1 + readProducts(survey.otherProducts).length <= FLOW_PRODUCT_SLOTS && form.criteria.length <= FLOW_CRITERIA_SLOTS;

// Datos de la primera pantalla
export function buildFlowData(survey: FlowSurvey, form: SurveyForm) {
  const questions = [survey.productQuestion ?? form.product.text, ...readProducts(survey.otherProducts).map((p) => p.question)];
  const data: Record<string, unknown> = {
    delivery_q: forFlow(form.delivery.text),
    delivery_options: stars(form.delivery.options),
    product_options: stars(form.product.options),
    recommend_q: forFlow(form.recommend.text),
    recommend_options: recommendOptions,
    comment_q: forFlow(form.comment.text),
  };
  for (let i = 0; i < FLOW_PRODUCT_SLOTS; i++) {
    const used = i < questions.length;
    data[`p${i}_visible`] = used;
    data[`p${i}_required`] = used;
    data[`p${i}_q`] = used ? forFlow(questions[i]!) : "-";
  }
  for (let i = 0; i < FLOW_CRITERIA_SLOTS; i++) {
    const criterion = form.criteria[i];
    data[`c${i}_visible`] = !!criterion;
    data[`c${i}_required`] = !!criterion;
    data[`c${i}_q`] = criterion ? criterion.text : "-";
    data[`c${i}_options`] = criterion ? options(criterion.options) : UNUSED;
  }
  return data;
}

const asInt = (value: unknown, min: number, max: number, what: string) => {
  const n = Number(value);
  if (value === "" || value == null || !Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`Respuesta no válida en el formulario: ${what}`);
  }
  return n;
};

// Respuestas del formulario → lo que espera submitForm
export function parseFlowAnswers(survey: FlowSurvey, form: SurveyForm, answers: Record<string, unknown>) {
  const others = readProducts(survey.otherProducts);
  const extra: Record<string, number> = {};
  others.forEach((p, i) => {
    extra[`p_${p.productId}`] = asInt(answers[`p${i + 1}`], 1, 5, p.name);
  });
  form.criteria.forEach((c, i) => {
    extra[c.id] = asInt(answers[`c${i}`], 1, c.options.length, c.text);
  });
  const comment = typeof answers.comment === "string" ? answers.comment.trim().slice(0, 1000) : "";
  return {
    scores: {
      deliveryScore: asInt(answers.delivery, 1, 5, "entrega"),
      productScore: asInt(answers.p0, 1, 5, "producto"),
      recommendScore: asInt(answers.recommend, 0, 10, "recomendación"),
    },
    comment: comment || undefined,
    extra,
  };
}

// ---- JSON del Flow (se publica una vez en Kapso; no depende de la encuesta del panel) ----

const optionsType = (example: Option[]) => ({
  type: "array",
  items: { type: "object", properties: { id: { type: "string" }, title: { type: "string" } } },
  __example__: example,
});
const string = (example: string) => ({ type: "string", __example__: example });
const boolean = (example: boolean) => ({ type: "boolean", __example__: example });

const slots = (count: number) => Array.from({ length: count }, (_, i) => i);
const radio = (name: string, source: string, extra: Record<string, unknown> = {}) => ({
  type: "RadioButtonsGroup",
  name,
  label: "Elija una opción",
  "data-source": source,
  ...extra,
});
const question = (text: string, extra: Record<string, unknown> = {}) => ({ type: "TextBody", text, "font-weight": "bold", ...extra });

export function buildFlowJson() {
  const productSlots = slots(FLOW_PRODUCT_SLOTS);
  const criteriaSlots = slots(FLOW_CRITERIA_SLOTS);
  const answerKeys = ["delivery", ...productSlots.map((i) => `p${i}`), ...criteriaSlots.map((i) => `c${i}`)];

  const first = {
    id: FLOW_FIRST_SCREEN,
    title: "Tu compra (1/2)",
    data: {
      delivery_q: string("¿Cómo fue la entrega?"),
      delivery_options: optionsType(stars(["Muy mal", "Mal", "Regular", "Bien", "Excelente"])),
      product_options: optionsType(stars(["Muy mal", "Mal", "Regular", "Bien", "Excelente"])),
      recommend_q: string("Del 0 al 10, ¿qué tanto recomendaría la empresa?"),
      recommend_options: optionsType(recommendOptions),
      comment_q: string("¿Quiere dejarnos un comentario?"),
      ...Object.fromEntries(
        productSlots.flatMap((i) => [
          [`p${i}_visible`, boolean(i === 0)],
          [`p${i}_required`, boolean(i === 0)],
          [`p${i}_q`, string("¿Cómo califica el producto?")],
        ]),
      ),
      ...Object.fromEntries(
        criteriaSlots.flatMap((i) => [
          [`c${i}_visible`, boolean(false)],
          [`c${i}_required`, boolean(false)],
          [`c${i}_q`, string("-")],
          [`c${i}_options`, optionsType(UNUSED)],
        ]),
      ),
    },
    layout: {
      type: "SingleColumnLayout",
      children: [
        { type: "TextHeading", text: "Sobre tu producto y envío" },
        {
          type: "Form",
          name: "form_envio",
          children: [
            question("${data.delivery_q}"),
            radio("delivery", "${data.delivery_options}", { required: true }),
            ...productSlots.flatMap((i) => [
              question(`\${data.p${i}_q}`, { visible: `\${data.p${i}_visible}` }),
              radio(`p${i}`, "${data.product_options}", {
                required: `\${data.p${i}_required}`,
                visible: `\${data.p${i}_visible}`,
              }),
            ]),
            ...criteriaSlots.flatMap((i) => [
              question(`\${data.c${i}_q}`, { visible: `\${data.c${i}_visible}` }),
              radio(`c${i}`, `\${data.c${i}_options}`, {
                required: `\${data.c${i}_required}`,
                visible: `\${data.c${i}_visible}`,
              }),
            ]),
            {
              type: "Footer",
              label: "Siguiente",
              "on-click-action": {
                name: "navigate",
                next: { type: "screen", name: FLOW_LAST_SCREEN },
                payload: {
                  ...Object.fromEntries(answerKeys.map((key) => [key, `\${form.${key}}`])),
                  recommend_q: "${data.recommend_q}",
                  recommend_options: "${data.recommend_options}",
                  comment_q: "${data.comment_q}",
                },
              },
            },
          ],
        },
      ],
    },
  };

  const last = {
    id: FLOW_LAST_SCREEN,
    title: "Tu compra (2/2)",
    terminal: true,
    success: true,
    data: {
      ...Object.fromEntries(answerKeys.map((key) => [key, string("1")])),
      recommend_q: string("Del 0 al 10, ¿qué tanto recomendaría la empresa?"),
      recommend_options: optionsType(recommendOptions),
      comment_q: string("¿Quiere dejarnos un comentario?"),
    },
    layout: {
      type: "SingleColumnLayout",
      children: [
        {
          type: "Form",
          name: "form_cierre",
          children: [
            question("${data.recommend_q}"),
            radio("recommend", "${data.recommend_options}", { required: true }),
            { type: "TextArea", name: "comment", label: "Comentarios", required: false, "max-length": 600, "helper-text": "${data.comment_q}" },
            {
              type: "Footer",
              label: "Enviar encuesta",
              "on-click-action": {
                name: "complete",
                payload: {
                  ...Object.fromEntries(answerKeys.map((key) => [key, `\${data.${key}}`])),
                  recommend: "${form.recommend}",
                  comment: "${form.comment}",
                },
              },
            },
          ],
        },
      ],
    },
  };

  return {
    version: "7.2",
    routing_model: { [FLOW_FIRST_SCREEN]: [FLOW_LAST_SCREEN], [FLOW_LAST_SCREEN]: [] },
    screens: [first, last],
  };
}
