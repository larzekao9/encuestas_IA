"use client";

import { useState, useTransition } from "react";
import type { Report } from "@/services/report.service";

export type GenerateReport = (values: Record<string, string | undefined>) => Promise<{ error?: string; report?: Report }>;

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <>
      <h3 className="mt-3 font-semibold">{title}</h3>
      <ul className="list-disc pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </>
  );
}

export interface HistoryItem {
  id: string;
  label: string;
  report: Report;
}

export function ReportPanel({ values, generate, history }: { values: Record<string, string | undefined>; generate: GenerateReport; history: HistoryItem[] }) {
  const [result, setResult] = useState<{ error?: string; report?: Report }>({});
  const [busy, start] = useTransition();
  const { report, error } = result;
  return (
    <section className="card text-sm">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <h2 className="text-base font-semibold">Reporte con IA</h2>
        <button type="button" disabled={busy} onClick={() => start(async () => setResult(await generate(values)))} className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white disabled:opacity-60">
          {busy ? "La IA está escribiendo…" : report ? "Volver a generar" : "Generar reporte"}
        </button>
        {report && <button type="button" onClick={() => window.print()} className="rounded border border-stone-300 bg-white px-3 py-1.5 font-medium">Imprimir o guardar PDF</button>}
        <span className="text-stone-500">Usa los filtros de arriba.</span>
      </div>
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      {history.length > 0 && (
        <details className="mt-2 print:hidden">
          <summary className="cursor-pointer text-stone-600">Reportes anteriores ({history.length})</summary>
          <ul className="mt-1 space-y-1">
            {history.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setResult({ report: item.report })} className="text-left underline">
                  {new Date(item.report.generatedAt).toLocaleString("es-BO")} · {item.label}
                  {item.report.isFallback ? " · solo datos" : ""}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {report && (
        <div className="mt-3">
          <p className="text-xs text-stone-500">
            Generado el {new Date(report.generatedAt).toLocaleString("es-BO")}
            {report.isFallback ? " · La IA no pudo redactarlo: se muestran solo los datos." : " · Texto redactado por IA: revíselo antes de compartirlo."}
          </p>
          <h3 className="mt-2 font-semibold">Resumen</h3>
          <p>{report.resumen}</p>
          <List title="Hallazgos" items={report.hallazgos} />
          <List title="Recomendaciones" items={report.recomendaciones} />
          <List title="Datos usados (calculados por la aplicación)" items={report.figures} />
        </div>
      )}
    </section>
  );
}
