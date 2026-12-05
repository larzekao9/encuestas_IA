"use client";

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Una sola serie: un solo color y sin leyenda
export function HorizontalBars({ data, unit, max }: { data: { name: string; value: number }[]; unit: string; max?: number }) {
  if (data.length === 0) return <p className="text-sm text-stone-500">Sin datos para estos filtros.</p>;
  return (
    <ResponsiveContainer width="100%" height={data.length * 34 + 30}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 32 }}>
        <CartesianGrid horizontal={false} stroke="#e7e5e4" />
        <XAxis type="number" domain={[0, max ?? "dataMax"]} allowDecimals={false} tick={{ fontSize: 12, fill: "#57534e" }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={190} tick={{ fontSize: 12, fill: "#1c1917" }} tickLine={false} />
        <Tooltip formatter={(value) => [`${value} ${unit}`, ""]} separator="" cursor={{ fill: "#f5f5f4" }} />
        <Bar dataKey="value" fill="#2a78d6" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={false}>
          <LabelList dataKey="value" position="right" style={{ fontSize: 12, fill: "#1c1917" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
