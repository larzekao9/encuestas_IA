"use client";

import { useState, useTransition } from "react";
import type { Criterion, SurveyForm } from "@/services/survey-form";

interface Result {
  error?: string;
  message?: string;
}

interface Props {
  initial: SurveyForm;
  original: SurveyForm;
  aiName: string;
  save: (content: string) => Promise<Result>;
  suggest: (topic: string) => Promise<Result & { suggestion?: { text: string; options: string[]; isFallback: boolean } }>;
}

const newId = () => `c_${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}`;
const plain = "rounded border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100 disabled:opacity-60";
const primary = "rounded bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60";

function Field({ label, value, onChange, max, rows, placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max: number;
  rows?: number;
  placeholder?: string;
}) {
  const props = { value, maxLength: max, placeholder, className: "input", onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  return (
    <label className="block text-sm font-medium">
      {label}
      {rows ? <textarea rows={rows} {...props} /> : <input {...props} />}
    </label>
  );
}

function Scale({ options, onChange }: { options: string[]; onChange: (options: string[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-5">
      {options.map((option, i) => (
        <label key={i} className="text-xs text-stone-600">
          Nota {i + 1}
          <input value={option} maxLength={20} className="input" onChange={(e) => onChange(options.map((o, j) => (j === i ? e.target.value : o)))} />
        </label>
      ))}
    </div>
  );
}

function CriterionEditor({ criterion, index, onChange, onRemove }: {
  criterion: Criterion;
  index: number;
  onChange: (criterion: Criterion) => void;
  onRemove: () => void;
}) {
  const { options, badUpTo } = criterion;
  const setOptions = (next: string[]) => onChange({ ...criterion, options: next, badUpTo: Math.min(badUpTo, next.length - 1) });
  return (
    <div className="space-y-2 rounded border border-stone-300 p-3">
      <Field label={`Criterio ${index + 1}: pregunta`} value={criterion.text} max={200} onChange={(text) => onChange({ ...criterion, text })} />
      <p className="text-xs text-stone-600">Respuestas que puede elegir el cliente, de la peor a la mejor:</p>
      {options.map((option, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className={`w-20 text-xs ${i < badUpTo ? "font-semibold text-red-700" : "text-stone-500"}`}>
            {i < badUpTo ? "Mala" : `Opción ${i + 1}`}
          </span>
          <input value={option} maxLength={24} aria-label={`Opción ${i + 1}`} className="input flex-1" onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))} />
          <button type="button" className={plain} disabled={options.length <= 2} onClick={() => setOptions(options.filter((_, j) => j !== i))}>Quitar</button>
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-3">
        <button type="button" className={plain} disabled={options.length >= 10} onClick={() => setOptions([...options, ""])}>Agregar respuesta</button>
        <label className="text-sm">
          ¿Cuántas son malas?
          <select value={badUpTo} className="input" onChange={(e) => onChange({ ...criterion, badUpTo: Number(e.target.value) })}>
            <option value={0}>Ninguna</option>
            {options.slice(1).map((_, i) => <option key={i} value={i + 1}>{i === 0 ? "La primera" : `Las ${i + 1} primeras`}</option>)}
          </select>
        </label>
        <button type="button" className="ml-auto text-sm text-red-700 underline" onClick={onRemove}>Eliminar criterio</button>
      </div>
    </div>
  );
}

function Bubble({ text, options }: { text: string; options?: string[] }) {
  return (
    <li className="rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
      <p className="whitespace-pre-wrap">{text}</p>
      {options && (
        <ul className="mt-1 border-t border-stone-200 pt-1 text-emerald-800">
          {options.map((o, i) => <li key={i}>○ {o}</li>)}
        </ul>
      )}
    </li>
  );
}

function Preview({ form }: { form: SurveyForm }) {
  const sample = (t: string) => t.replaceAll("{cliente}", "Juan Pérez").replaceAll("{pedido}", "PED-1001").replaceAll("{producto}", "SUPER POLLO");
  const numbered = (labels: string[]) => labels.map((l, i) => `${i + 1} - ${l}`);
  return (
    <ul className="space-y-2 rounded-lg bg-stone-200 p-3">
      <Bubble text={`${sample(form.greeting)}\n\n${form.delivery.text}`} options={numbered(form.delivery.options)} />
      <Bubble text={form.product.text ? sample(form.product.text) : "(La IA escribe aquí una pregunta sobre el producto)"} options={numbered(form.product.options)} />
      <Bubble text={form.recommend.text} />
      {form.criteria.map((c) => <Bubble key={c.id} text={c.text || "(sin pregunta)"} options={c.options} />)}
      <Bubble text={form.comment.text} />
      <Bubble text={form.thanks} />
    </ul>
  );
}

export function SurveyFormView({ initial, original, aiName, save, suggest }: Props) {
  const [form, setForm] = useState(initial);
  const [result, setResult] = useState<Result>({});
  const [topic, setTopic] = useState("");
  const [aiNote, setAiNote] = useState<Result>({});
  const [saving, startSaving] = useTransition();
  const [thinking, startThinking] = useTransition();

  const change = (patch: Partial<SurveyForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setResult({});
  };
  const addCriterion = (text: string, options: string[]) => {
    setForm((f) => ({ ...f, criteria: [...f.criteria, { id: newId(), text, options, badUpTo: 1 }] }));
    setResult({});
  };
  const full = form.criteria.length >= 8;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Encuesta</h1>
      <div className="card text-sm">
        <p className="font-semibold">¿Dónde trabaja la IA? Usa {aiName}.</p>
        <ul className="list-disc pl-5">
          <li>Escribe la pregunta del producto, si usted deja ese campo vacío.</li>
          <li>Pregunta qué pasó cuando una respuesta es mala (máximo 2 veces).</li>
          <li>Lee las respuestas y comentarios: resumen, temas y gravedad.</li>
          <li>Le propone criterios nuevos; usted los revisa antes de guardar.</li>
        </ul>
        <p className="mt-1 text-stone-600">Las notas y porcentajes los calcula la aplicación, no la IA.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          <section className="card space-y-2">
            <h2 className="font-semibold">Saludo</h2>
            <Field label="Mensaje inicial" rows={3} max={600} value={form.greeting} onChange={(greeting) => change({ greeting })} />
            <p className="text-xs text-stone-600">{"Puede usar {cliente}, {pedido} y {producto}."}</p>
          </section>

          <section className="card space-y-2">
            <h2 className="font-semibold">Entrega (nota 1 a 5)</h2>
            <Field label="Pregunta" max={200} value={form.delivery.text} onChange={(text) => change({ delivery: { ...form.delivery, text } })} />
            <Scale options={form.delivery.options} onChange={(options) => change({ delivery: { ...form.delivery, options } })} />
          </section>

          <section className="card space-y-2">
            <h2 className="font-semibold">Producto (nota 1 a 5)</h2>
            <Field label="Pregunta" max={200} placeholder="Vacío: la IA la escribe según el producto" value={form.product.text} onChange={(text) => change({ product: { ...form.product, text } })} />
            <p className="text-xs text-stone-600">Se pregunta una vez por cada producto del pedido; use {"{producto}"} para nombrarlo. Mejor «¿Cómo…?» que una de sí o no.</p>
            <Scale options={form.product.options} onChange={(options) => change({ product: { ...form.product, options } })} />
          </section>

          <section className="card space-y-2">
            <h2 className="font-semibold">Recomendación (0 a 10)</h2>
            <Field label="Pregunta" max={300} value={form.recommend.text} onChange={(text) => change({ recommend: { text } })} />
          </section>

          <section className="card space-y-3">
            <h2 className="font-semibold">Mis criterios</h2>
            <p className="text-sm text-stone-600">Agregue lo que quiera evaluar: empaque, puntualidad, trato del repartidor…</p>
            {form.criteria.map((criterion, i) => (
              <CriterionEditor
                key={criterion.id}
                index={i}
                criterion={criterion}
                onChange={(next) => change({ criteria: form.criteria.map((c) => (c.id === next.id ? next : c)) })}
                onRemove={() => change({ criteria: form.criteria.filter((c) => c.id !== criterion.id) })}
              />
            ))}
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex-1 text-sm">
                ¿Qué quiere evaluar?
                <input value={topic} maxLength={120} placeholder="Ej.: el estado del empaque" className="input" onChange={(e) => setTopic(e.target.value)} />
              </label>
              <button
                type="button"
                className={primary}
                disabled={thinking || full}
                onClick={() => startThinking(async () => {
                  const { suggestion, error } = await suggest(topic);
                  if (!suggestion) return setAiNote({ error });
                  addCriterion(suggestion.text, suggestion.options);
                  setTopic("");
                  setAiNote({ message: suggestion.isFallback ? "La IA no respondió: se puso un ejemplo para que lo edite." : "La IA agregó una propuesta. Revísela y guarde." });
                })}
              >
                {thinking ? "La IA está pensando…" : "Proponer con IA"}
              </button>
              <button type="button" className={plain} disabled={full} onClick={() => addCriterion("", ["", ""])}>Crear a mano</button>
            </div>
            {aiNote.error && <p role="alert" className="text-sm text-red-700">{aiNote.error}</p>}
            {aiNote.message && <p role="status" className="text-sm text-emerald-800">{aiNote.message}</p>}
          </section>

          <section className="card space-y-2">
            <h2 className="font-semibold">Final y reglas</h2>
            <Field label="Pregunta de comentario" max={300} value={form.comment.text} onChange={(text) => change({ comment: { text } })} />
            <Field label="Mensaje de gracias" max={500} value={form.thanks} onChange={(thanks) => change({ thanks })} />
            <Field label="Mensaje cuando el caso es grave" max={500} value={form.handoff} onChange={(handoff) => change({ handoff })} />
            <label className="block text-sm font-medium">
              Preguntar qué pasó si la nota de entrega o producto es
              <select value={form.lowScore} className="input" onChange={(e) => change({ lowScore: Number(e.target.value) })}>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? "1" : `${n} o menos`}</option>)}
              </select>
            </label>
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={primary} disabled={saving} onClick={() => startSaving(async () => setResult(await save(JSON.stringify(form))))}>
              {saving ? "Guardando…" : "Guardar encuesta"}
            </button>
            <button type="button" className={plain} onClick={() => { setForm(original); setResult({ message: "Textos originales cargados. Falta guardar." }); }}>Volver a la original</button>
            {result.error && <p role="alert" className="text-sm text-red-700">{result.error}</p>}
            {result.message && <p role="status" className="text-sm text-emerald-800">{result.message}</p>}
          </div>
        </div>

        <aside className="space-y-2 lg:sticky lg:top-4 lg:h-fit">
          <h2 className="font-semibold">Así la verá el cliente</h2>
          <Preview form={form} />
        </aside>
      </div>
    </div>
  );
}
