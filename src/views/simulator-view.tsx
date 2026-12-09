import Link from "next/link";
import { orderLabel } from "@/lib/order-code";
import { effectiveTopics, TOPICS } from "@/services/survey-rules";
import { productNames, productScores, readAnswers, readForm, readProducts } from "@/services/survey-form";
import type { SurveyDetail, SurveyModel } from "@/models/survey.model";
import { Conversation } from "./conversation";
import { ScrollToNew } from "./scroll-to-new";
import { formatDate, SENTIMENT, SEVERITY, SURVEY_STATUS } from "./labels";
import { ActionForm, Submit, type FormAction } from "./ui";

type Conversations = Awaited<ReturnType<SurveyModel["listConversations"]>>;

export function SimulatorListView({ surveys }: { surveys: Conversations }) {
  return (
    <>
      <h1 className="mb-2 text-xl font-bold">Conversaciones de WhatsApp</h1>
      <p className="mb-4 text-sm text-stone-600">Aquí se ve lo que recibiría el cliente. Aparecen las 100 encuestas más recientes.</p>
      {surveys.length === 0 && <p className="card">Todavía no hay encuestas. Cree un pedido y márquelo como entregado.</p>}
      <ul className="space-y-2">
        {surveys.map((s) => (
          <li key={s.id}>
            <Link href={`/simulador/${s.id}`} className="card block hover:bg-stone-100">
              <strong>{s.order.customer.name}</strong> · {orderLabel(s.order.number)} · {productNames(s)} · {SURVEY_STATUS[s.status]}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Scale({ name, legend, from, to }: { name: string; legend: string; from: number; to: number }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => (
          <label key={n} className="flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-sm">
            <input type="radio" name={name} value={n} required /> {n}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SimulatorChatView({ readOnly, survey, submitSurvey, sendReply, expireSurvey, correctTopics }: {
  readOnly: boolean;
  survey: SurveyDetail;
  submitSurvey: FormAction;
  sendReply: FormAction;
  expireSurvey: FormAction;
  correctTopics: FormAction;
}) {
  const hidden = <input type="hidden" name="surveyId" value={survey.id} />;
  const { analysis } = survey;
  const form = readForm(survey.form);
  return (
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <section className="space-y-3">
        <h1 className="text-lg font-bold">WhatsApp de {survey.order.customer.name}</h1>
        <div className="space-y-3 rounded-lg bg-stone-200 p-3">
          <Conversation messages={survey.messages} />
          <ScrollToNew count={survey.messages.length} />
          {!readOnly && survey.status === "SENT" && (
            <ActionForm action={submitSurvey} className="card space-y-3">
              {hidden}
              <Scale name="deliveryScore" legend={`${form.delivery.text} (1 a 5)`} from={1} to={5} />
              <Scale name="productScore" legend={`${survey.productQuestion} (1 a 5)`} from={1} to={5} />
              {readProducts(survey.otherProducts).map((p) => (
                <Scale key={p.productId} name={`p_${p.productId}`} legend={`${p.question} (1 a 5)`} from={1} to={5} />
              ))}
              <Scale name="recommendScore" legend={form.recommend.text} from={0} to={10} />
              {form.criteria.map((c) => (
                <fieldset key={c.id}>
                  <legend className="text-sm font-medium">{c.text}</legend>
                  <div className="flex flex-wrap gap-2">
                    {c.options.map((option, i) => (
                      <label key={option} className="flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-sm">
                        <input type="radio" name={c.id} value={i + 1} required /> {option}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <label className="block text-sm">Comentario (opcional)<textarea name="comment" rows={2} className="input" /></label>
              <Submit>Enviar respuestas</Submit>
            </ActionForm>
          )}
          {!readOnly && survey.status === "FOLLOW_UP" && (
            // La clave vacía el cuadro después de cada mensaje
            <ActionForm key={survey.messages.length} action={sendReply} className="flex flex-wrap gap-2">
              {hidden}
              <input name="text" required aria-label="Respuesta del cliente" placeholder="Responder como el cliente…" className="input flex-1" />
              <Submit>Enviar</Submit>
            </ActionForm>
          )}
        </div>
        {!readOnly && (survey.status === "SENT" || survey.status === "FOLLOW_UP") && (
          <ActionForm action={expireSurvey}>{hidden}<Submit variant="plain">Simular vencimiento</Submit></ActionForm>
        )}
      </section>
      <aside className="card h-fit space-y-1 text-sm">
        <h2 className="font-semibold">Vista del encargado</h2>
        <p>Pedido {orderLabel(survey.order.number)}</p>
        {productScores(survey).map((p) => (
          <p key={p.name}>{p.name}: <strong>{p.score === null ? "sin nota" : `${p.score} de 5`}</strong></p>
        ))}
        <p>Estado: {SURVEY_STATUS[survey.status]}</p>
        {readAnswers(survey.extraAnswers).map((a) => (
          <p key={a.id} className={a.bad ? "text-red-700" : undefined}>{a.question} <strong>{a.label}</strong></p>
        ))}
        {analysis && (
          <>
            <hr className="my-2 border-stone-200" />
            <p className="text-xs font-semibold uppercase text-stone-500">Lo que dijo el cliente</p>
            {analysis.customerQuote ? <p>«{analysis.customerQuote}»</p> : <p className="italic text-stone-500">Sin comentario: solo calificaciones.</p>}
            <p className="pt-1 text-xs font-semibold uppercase text-stone-500">Interpretación automática (no es palabra del cliente)</p>
            <p>Sentimiento: {SENTIMENT[analysis.sentiment]}</p>
            <p>Gravedad: {SEVERITY[analysis.severity]}</p>
            <p>Temas de la IA: {analysis.topics.join(", ") || "ninguno"}</p>
            {analysis.correctedAt && (
              <p className="font-medium">Corregido por una persona el {formatDate(analysis.correctedAt)}: {analysis.correctedTopics.join(", ") || "ninguno"}</p>
            )}
            <details className="py-1">
              <summary className="cursor-pointer font-medium underline">Corregir temas</summary>
              <ActionForm action={correctTopics} className="mt-2 space-y-2">
                {hidden}
                <p className="text-xs text-stone-500">Marca los temas que sí corresponden. Estos son los que cuentan en el dashboard. Lo que dijo la IA no se borra.</p>
                {TOPICS.map((topic) => (
                  <label key={topic} className="flex items-center gap-2">
                    <input type="checkbox" name="topics" value={topic} defaultChecked={effectiveTopics(analysis).includes(topic)} /> {topic}
                  </label>
                ))}
                <div className="flex flex-wrap gap-2">
                  <Submit>Guardar corrección</Submit>
                  {analysis.correctedAt && <button type="submit" name="restore" value="1" className="rounded border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100">Volver a los de la IA</button>}
                </div>
              </ActionForm>
            </details>
            <p>{analysis.summary}</p>
            <p className="text-xs text-stone-500">Analizado por: {analysis.provider}{analysis.model ? ` (${analysis.model})` : ""}</p>
          </>
        )}
        {survey.alert && <Link href={`/alertas/${survey.alert.id}`} className="block font-semibold text-red-700 underline">Alerta generada</Link>}
      </aside>
    </div>
  );
}
