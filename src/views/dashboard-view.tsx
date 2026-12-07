import type { Dashboard } from "@/services/dashboard.service";
import type { SavedReportItem } from "@/services/report.service";
import { HorizontalBars } from "./bar-chart";
import { ReportPanel, type GenerateReport } from "./report-panel";

interface Props {
  data: Dashboard;
  options: { categories: { id: string; name: string }[]; products: { id: string; name: string }[] };
  values: { desde?: string; hasta?: string; categoria?: string; producto?: string };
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

const show = (value: number | null, suffix = "") => (value === null ? "—" : `${value}${suffix}`);

export function DashboardView({ data, options, values, history, generateReport }: Props) {
  const tiles = [
    ["Encuestas enviadas", String(data.sent), ""],
    ["Tasa de respuesta", show(data.responseRate, " %"), `${data.answered} respondidas`],
    ["Satisfacción", show(data.satisfaction, " %"), "notas 4 y 5"],
    ["NPS", show(data.nps), "de -100 a 100"],
  ];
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

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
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
          <h2 className="mb-2 font-semibold">Productos: nota promedio (1 a 5)</h2>
          <HorizontalBars data={data.products} unit="de 5" max={5} />
          {data.products.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer">Ver tabla</summary>
              <table className="table">
                <thead><tr><th>Producto</th><th>Nota</th><th>Respuestas</th></tr></thead>
                <tbody>{data.products.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.value}</td><td>{p.count}</td></tr>)}</tbody>
              </table>
            </details>
          )}
        </section>
        <section className="card">
          <h2 className="mb-2 font-semibold">Temas de queja</h2>
          <HorizontalBars data={data.topics} unit="encuestas" />
        </section>
      </div>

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
