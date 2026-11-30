"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/finance/money";

const axis = { fill: "var(--muted)", fontSize: 12 };
const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--fg)" };
const compact = (cents: number) => {
  const v = cents / 100;
  return Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
};

/** Barras de receitas x despesas por mês. Os valores também aparecem em tabela na página. */
export function MonthlyBars({ data }: { data: { label: string; income: number; expense: number }[] }) {
  return (
    <div className="h-64 w-full" aria-hidden>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={compact} width={48} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMoney(Number(v))} cursor={{ fill: "var(--surface-2)" }} />
          <Legend wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
          <Bar dataKey="income" name="Receitas" fill="var(--pos)" radius={[6, 6, 0, 0]} />
          <Bar dataKey="expense" name="Despesas (competência)" fill="var(--neg)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SourcePie({ data }: { data: { name: string; value: number; color: string }[] }) {
  return (
    <div className="h-56 w-full" aria-hidden>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="var(--surface)">
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMoney(Number(v))} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LineSeries({ data, series }: { data: Record<string, number | string>[]; series: { key: string; name: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="h-60 w-full" aria-hidden>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={compact} width={48} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMoney(Number(v))} />
          <Legend wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={false} strokeDasharray={s.dashed ? "6 4" : undefined} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
