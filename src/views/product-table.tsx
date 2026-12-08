"use client";

import { useMemo, useState } from "react";

type Row = { name: string; value: number; count: number };
const PAGE = 20;

// Todos los productos: con buscador y páginas, porque pueden ser cientos
export function ProductTable({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"nota" | "respuestas">("nota");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => (sort === "nota" ? a.value - b.value || b.count - a.count : b.count - a.count || a.value - b.value));
  }, [rows, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE, (current + 1) * PAGE);

  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          placeholder="Buscar producto"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setPage(0); }}
          className="input"
        />
        <label>Ordenar por{" "}
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="input">
            <option value="nota">Nota (peores primero)</option>
            <option value="respuestas">Más respuestas</option>
          </select>
        </label>
        <span className="text-stone-500">{filtered.length} productos</span>
      </div>
      <table className="table">
        <thead><tr><th>Producto</th><th>Nota</th><th>Respuestas</th></tr></thead>
        <tbody>
          {visible.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.value}</td><td>{r.count}</td></tr>)}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} className="underline disabled:opacity-40">Anterior</button>
          <span>Página {current + 1} de {pages}</span>
          <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="underline disabled:opacity-40">Siguiente</button>
        </div>
      )}
    </div>
  );
}
