import type { Dashboard } from "@/services/dashboard.service";
import type { topicCases } from "@/services/dashboard.service";
import { GRAVE_TOPICS } from "@/services/survey-rules";
import type { SavedReportItem } from "@/services/report.service";
import { HorizontalBars } from "./bar-chart";
import { ProductTable } from "./product-table";
import { ReportPanel, type GenerateReport } from "./report-panel";

interface Props {
  data: Dashboard;
  options: { categories: { id: string; name: string }[]; products: { id: string; name: string }[] };
  values: { desde?: string; hasta?: string; categoria?: string; producto?: string; tema?: string };
  trends: Record<string, number>;
  cases: ReturnType<typeof topicCases>[number][];
  history: SavedReportItem[];
  generateReport: GenerateReport;
}

// "01/12 a 31/12 · Categoría · Producto" con los filtros que tenía el reporte
function describe(filters: Props["values"], options: Props["options"]) {
  const date = (iso?: string) => iso?.split("-").reverse().join("/");
  const period = filters.desde || filters.hasta ? `${date(filters.desde) ?? "…"} a ${date(filters.hasta) ?? "…"}` : "Todo el período";
  return [
    period,
    options.categories.find((c) => c.id === filters.categoria)?.name,
    options.products.find((p) => p.id === filters.producto)?.name,
  ].filter(Boolean).join(" · ");
}

// Un producto con una o dos notas no dice nada todavía
const MIN_RESPONSES = 3;

const show = (value: number | null, suffix = "") => (value === null ? "—" : `${value}${suffix}`);

export function DashboardView({ data, options, values, trends, cases, history, generateReport }: Props) {
  const tiles = [
    ["Encuestas enviadas", String(data.sent), ""],
    ["Tasa de respuesta", show(data.responseRate, " %"), `${data.answered} respondidas`],
    ["Satisfacción de entrega", show(data.deliverySatisfaction, " %"), `notas 4 y 5 · ${data.deliveryCount} respuestas`],
    ["Satisfacción de producto", show(data.productSatisfaction, " %"), `notas 4 y 5 · ${data.productCount} respuestas`],
    ["NPS", show(data.nps), `de -100 a 100 · ${data.npsCount} respuestas`],
  ];
  const reliable = data.products.filter((p) => p.count >= MIN_RESPONSES);
  const worst = [...reliable].sort((a, b) => a.value - b.value || b.count - a.count).slice(0, 10);
  const best = [...reliable].sort((a, b) => b.value - a.value || b.count - a.count).slice(0, 5);
  // Las quejas graves primero; el resto, de más a menos frecuentes
  const topics = data.topics
    .map((t) => ({ ...t, grave: GRAVE_TOPICS.includes(t.name), percent: data.answered ? Math.round((t.value / data.answered) * 100) : null }))
    .sort((a, b) => Number(b.grave) - Number(a.grave) || b.value - a.value);
  // Enlace a un tema (o a cerrarlo) conservando los filtros de arriba
  const topicHref = (tema?: string) => {
    const { tema: _omit, ...rest } = values;
    const params = new URLSearchParams(Object.entries({ ...rest, ...(tema ? { tema } : {}) }).filter(([, v]) => v) as [string, string][]);
    return `/dashboard${params.size ? `?${params}` : ""}`;
  };
  const hasTrends = Object.keys(trends).length > 0;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Dashboard</h1>
      <form className="card flex flex-wrap items-end gap-3 text-sm print:hidden">
        <label>Desde<input type="date" name="desde" defaultValue={values.desde} className="input" /></label>
        <label>Hasta<input type="date" name="hasta" defaultValue={values.hasta} className="input" /></label>
        <label>Categoría
          <select name="categoria" defaultValue={values.categoria ?? ""} className="input">
            <option value="">Todas</option>
            {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Producto
          <select name="producto" defaultValue={values.producto ?? ""} className="input">
            <option value="">Todos</option>
            {options.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white">Filtrar</button>
        <a href="/dashboard" className="py-1.5 underline">Quitar filtros</a>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="card">
            <div className="text-sm text-stone-600">{label}</div>
            <div className="text-3xl font-semibold">{value}</div>
            <div className="text-xs text-stone-500">{note}</div>
          </div>
        ))}
      </div>

      <ReportPanel
        key={JSON.stringify(values)}
        values={values}
        generate={generateReport}
        history={history.map((h) => ({ ...h, label: describe(h.filters, options) }))}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-semibold">Categorías: nota promedio (1 a 5)</h2>
          <HorizontalBars
            data={data.categories.map((c) => ({
              name: `${options.categories.find((o) => o.id === c.id)?.name ?? "Sin categoría"} (${c.count})`,
              value: c.value,
            }))}
            unit="de 5"
            max={5}
          />
          <p className="text-xs text-stone-500">Entre paréntesis, el número de respuestas.</p>
        </section>

        <section className="card">
          <h2 className="mb-2 font-semibold">Temas de queja</h2>
          {topics.length === 0 && <p className="text-sm text-stone-500">Sin quejas para estos filtros.</p>}
          <ul className="space-y-1 text-sm">
            {topics.map((t) => {
              const delta = trends[t.name];
              return (
                <li key={t.name}>
                  <a
                    href={topicHref(t.name)}
                    className={`flex items-center justify-between gap-3 rounded px-2 py-1 hover:bg-stone-100 ${t.grave ? "bg-red-50 text-red-900" : ""} ${values.tema === t.name ? "ring-2 ring-emerald-700" : ""}`}
                  >
                    <span>{t.grave && <strong>Grave · </strong>}{t.name}</span>
                    <span className="whitespace-nowrap">
                      {t.value} {t.value === 1 ? "encuesta" : "encuestas"}{t.percent !== null && ` · ${t.percent} %`}
                      {delta !== undefined && delta !== 0 && (
                        <span className={delta > 0 ? "ml-2 text-red-700" : "ml-2 text-emerald-700"}>
                          {delta > 0 ? "▲" : "▼"} {Math.abs(delta)} pts
                        </span>
                      )}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-stone-500">
            Pulsa un tema para ver las encuestas.{" "}
            {hasTrends ? "▲▼ comparan con el período anterior de la misma duración." : "Con Desde y Hasta verás si suben o bajan."}
          </p>
          {topics.some((t) => t.grave) && (
            <p className="mt-2 text-sm"><a href="/alertas" className="underline">Ver alertas</a></p>
          )}
        </section>
      </div>

      {values.tema && (
        <section className="card">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Encuestas con «{values.tema}» ({cases.length})</h2>
            <a href={topicHref()} className="text-sm underline">Cerrar</a>
          </div>
          {cases.length === 0 && <p className="text-sm text-stone-500">No hay encuestas con este tema para estos filtros.</p>}
          <ul className="divide-y divide-stone-200 text-sm">
            {cases.map((c) => (
              <li key={c.id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><strong>{c.product}</strong>{c.grave && <span className="ml-2 rounded bg-red-100 px-1.5 text-red-900">Grave</span>}</span>
                  <span className="text-stone-500">
                    {c.date.toLocaleDateString("es-BO", { timeZone: "America/La_Paz" })} · entrega {show(c.deliveryScore)} · producto {show(c.productScore)}
                  </span>
                </div>
                {c.quote && <p className="mt-1 italic">«{c.quote}»</p>}
                <p className="text-stone-600">{c.summary}</p>
                <a href={`/simulador/${c.id}`} className="text-xs underline">Ver conversación</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-semibold">Productos a revisar</h2>
          <p className="mb-2 text-xs text-stone-500">Los 10 con peor nota y al menos {MIN_RESPONSES} respuestas.</p>
          <RankedList rows={worst} empty={`Ningún producto llega aún a ${MIN_RESPONSES} respuestas.`} />
        </section>
        <section className="card">
          <h2 className="mb-2 font-semibold">Mejores productos</h2>
          <p className="mb-2 text-xs text-stone-500">Los 5 con mejor nota y al menos {MIN_RESPONSES} respuestas.</p>
          <RankedList rows={best} empty={`Ningún producto llega aún a ${MIN_RESPONSES} respuestas.`} />
        </section>
      </div>

      <details className="card text-sm">
        <summary className="cursor-pointer font-semibold">Todos los productos ({data.products.length})</summary>
        <div className="mt-3"><ProductTable rows={data.products} /></div>
      </details>

      {data.criteria.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.criteria.map((c) => (
            <section key={c.id} className="card">
              <h2 className="font-semibold">{c.question}</h2>
              <p className="mb-2 text-xs text-stone-500">{c.total} respuestas · {c.badPercent} % malas</p>
              <HorizontalBars data={c.answers} unit="respuestas" />
            </section>
          ))}
        </div>
      )}

      <section className="card">
        <h2 className="mb-2 font-semibold">Entregas por repartidor</h2>
        <table className="table">
          <thead><tr><th>Repartidor</th><th>Entregas</th><th>Nota de entrega (1 a 5)</th></tr></thead>
          <tbody>
            {data.drivers.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.deliveries}</td><td>{show(d.deliveryAverage)}</td></tr>)}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function RankedList({ rows, empty }: { rows: { name: string; value: number; count: number }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-stone-500">{empty}</p>;
  return (
    <ol className="space-y-1 text-sm">
      {rows.map((r) => (
        <li key={r.name} className="flex items-center justify-between gap-3">
          <span>{r.name}</span>
          <span className="whitespace-nowrap"><strong>{r.value}</strong> de 5 · {r.count} resp.</span>
        </li>
      ))}
    </ol>
  );
}
