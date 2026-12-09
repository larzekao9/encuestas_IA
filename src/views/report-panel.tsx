"use client";

import { useState, useTransition } from "react";
import type { Report } from "@/services/report.service";

export type GenerateReport = (values: Record<string, string | undefined>) => Promise<{ error?: string; report?: Report }>;

export interface HistoryItem {
  id: string;
  label: string;
  report: Report;
}

// Los datos llegan como frases armadas por la aplicación ("Producto X: nota…"): se agrupan por su inicio
const GROUPS = [
  { title: "Productos", prefix: "Producto " },
  { title: "Quejas", prefix: "Queja " },
  { title: "Criterios propios", prefix: "Criterio " },
];

const when = (iso: string | Date) =>
  new Date(iso).toLocaleString("es-BO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/La_Paz" });

function Block({ title, tone, items }: { title: string; tone: "findings" | "actions"; items: string[] }) {
  if (!items.length) return null;
  const actions = tone === "actions";
  return (
    <div className={`rounded-lg border p-4 ${actions ? "border-amber-200 bg-amber-50" : "border-stone-200 bg-stone-50"}`}>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <ol className="space-y-2">
        {items.map((item, i) => (
          <li key={item} className="flex gap-3">
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${actions ? "bg-amber-200 text-amber-900" : "bg-stone-200 text-stone-700"}`}
              aria-hidden
            >
              {i + 1}
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Figures({ figures }: { figures: string[] }) {
  const grouped = GROUPS.map((g) => ({ ...g, items: figures.filter((f) => f.startsWith(g.prefix)) }));
  const general = figures.filter((f) => !GROUPS.some((g) => f.startsWith(g.prefix)));
  return (
    <details className="rounded-lg border border-stone-200 print:open">
      <summary className="cursor-pointer px-4 py-2 font-medium">Ver los datos en que se basa ({figures.length})</summary>
      <div className="space-y-3 border-t border-stone-200 px-4 py-3">
        <p className="text-xs text-stone-500">Estas cifras las calcula la aplicación, no la IA.</p>
        {general.length > 0 && <ul className="space-y-1">{general.map((f) => <li key={f}>{f}</li>)}</ul>}
        {grouped.filter((g) => g.items.length > 0).map((g) => (
          <details key={g.title} className="rounded border border-stone-100 print:open">
            <summary className="cursor-pointer px-3 py-1.5 text-stone-700">{g.title} ({g.items.length})</summary>
            <ul className="max-h-64 space-y-1 overflow-y-auto px-3 pb-2 pt-1 text-stone-600 print:max-h-none">
              {g.items.map((f) => <li key={f}>{f.replace(g.prefix, "")}</li>)}
            </ul>
          </details>
        ))}
      </div>
    </details>
  );
}

export function ReportPanel({ values, generate, history }: { values: Record<string, string | undefined>; generate: GenerateReport; history: HistoryItem[] }) {
  const [result, setResult] = // Al entrar se muestra el último reporte guardado, si lo hay
  useState<{ error?: string; report?: Report }>({ report: history[0]?.report });
  const [busy, start] = useTransition();
  const { report, error } = result;
  return (
    <section className="card space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-base font-semibold">Reporte con IA</h2>
          <p className="text-stone-500">Resume el período que filtraste arriba y propone qué hacer.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {report && (
            <button type="button" onClick={() => window.print()} className="rounded border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100">
              Imprimir o guardar PDF
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => start(async () => setResult(await generate(values)))}
            className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {busy ? "La IA está escribiendo…" : report ? "Volver a generar" : "Generar reporte"}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">{error}</p>}

      {busy && (
        <div className="animate-pulse space-y-2" aria-hidden>
          <div className="h-4 w-3/4 rounded bg-stone-200" />
          <div className="h-4 w-full rounded bg-stone-200" />
          <div className="h-4 w-2/3 rounded bg-stone-200" />
        </div>
      )}

      {!busy && !report && !error && (
        <p className="rounded border border-dashed border-stone-300 px-3 py-4 text-center text-stone-500">
          Aún no hay reporte. Pulsa <strong>Generar reporte</strong> para ver un resumen, los hallazgos y las recomendaciones.
        </p>
      )}

      {!busy && report && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-stone-500">Generado el {when(report.generatedAt)}</span>
            {report.isFallback ? (
              <span className="rounded-full bg-stone-200 px-2 py-0.5 font-medium text-stone-700">Solo datos: la IA no pudo redactar su interpretación</span>
            ) : (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">Datos de la aplicación + interpretación de la IA</span>
            )}
          </div>

          <div className="rounded-lg border-l-4 border-emerald-600 bg-emerald-50 p-4">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-900">Resumen</h3>
            <p className="text-base leading-relaxed">{report.resumen}</p>
          </div>

          {report.interpretacion && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-4">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-900">Interpretación de la IA</h3>
              <p className="leading-relaxed">{report.interpretacion}</p>
              <p className="mt-2 text-xs text-sky-800">Es una lectura general: no trae cifras ni productos. Los datos exactos están en el resumen y en los hallazgos.</p>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Block title="Qué encontramos" tone="findings" items={report.hallazgos} />
            <Block title="Qué hacer" tone="actions" items={report.recomendaciones} />
          </div>

          <Figures figures={report.figures} />
        </div>
      )}

      {history.length > 0 && (
        <details className="print:hidden">
          <summary className="cursor-pointer text-stone-600">Reportes anteriores ({history.length})</summary>
          <ul className="mt-2 divide-y divide-stone-100 rounded border border-stone-200">
            {history.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setResult({ report: item.report })}
                  className={`flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-stone-50 ${report?.generatedAt === item.report.generatedAt ? "bg-emerald-50" : ""}`}
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-stone-500">
                    {when(item.report.generatedAt)}
                    {item.report.isFallback ? " · solo datos" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
