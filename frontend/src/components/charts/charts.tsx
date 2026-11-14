"use client";

import { ChartColumn, ChartNoAxesColumn, Table2 } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart as RLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { cn } from "@/utils";

/*
 * Chart conventions (dataviz skill): one series uses slot 1 and has no legend;
 * two or more series get a legend; bars are <= 24px with rounded data ends;
 * gridlines are solid hairlines; every chart can switch to a table view.
 * Bars grow and lines draw in once when a chart appears (never under reduced
 * motion), so the eye is led to the data without waiting on it.
 */

/** Recharts animation props shared by every series. */
function useDrawIn() {
  const reduce = useReducedMotion();
  return (index = 0) => ({ isAnimationActive: !reduce, animationDuration: 700, animationBegin: index * 120, animationEasing: "ease-out" as const });
}

export const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)", "var(--series-7)", "var(--series-8)"];

const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });
const tick = { fill: "var(--chart-muted)", fontSize: 12 };

export type Datum = { label: string; [series: string]: string | number };
export type Series = { key: string; label: string; color?: string };

function TooltipBox({ active, payload, label, valueFormat }: TooltipContentProps<number, string> & { valueFormat?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-xs shadow-md">
      <p className="mb-1 text-muted-foreground">{label}</p>
      <ul className="space-y-0.5">
        {payload.map((p) => (
          <li key={String(p.dataKey)} className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded-full" style={{ background: p.color }} aria-hidden />
            <span className="tabular text-sm font-semibold text-foreground">{valueFormat ? valueFormat(Number(p.value)) : Number(p.value).toLocaleString()}</span>
            {payload.length > 1 && <span className="text-muted-foreground">{p.name}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Title, optional description, and a chart/table toggle around any chart. */
export function ChartFrame({
  title,
  description,
  data,
  series,
  children,
  className,
  height = 260,
  empty,
}: {
  title: string;
  description?: ReactNode;
  data: Datum[];
  series: Series[];
  children: ReactNode;
  className?: string;
  height?: number;
  empty?: string;
}) {
  const [table, setTable] = useState(false);
  const hasData = data.some((d) => series.some((s) => Number(d[s.key]) > 0));
  return (
    <section className={cn("rounded-xl border border-border bg-surface shadow-xs", className)}>
      <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{title}</h3>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {hasData && (
          <button
            type="button"
            onClick={() => setTable((t) => !t)}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground"
            aria-pressed={table}
          >
            {table ? <ChartColumn className="size-4" /> : <Table2 className="size-4" />}
            {table ? "Chart" : "Table"}
          </button>
        )}
      </div>
      <div className="px-2 pb-3 pt-2 sm:px-3">
        {!hasData ? (
          <div className="flex animate-fade-in flex-col items-center justify-center gap-3 text-sm text-muted-foreground" style={{ height }}>
            <span className="flex size-12 items-center justify-center rounded-full bg-surface-muted text-subtle-foreground">
              <ChartNoAxesColumn className="size-5" aria-hidden />
            </span>
            {empty ?? "No data for this period yet"}
          </div>
        ) : table ? (
          <div className="max-h-[320px] animate-fade-in overflow-auto px-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Label</th>
                  {series.map((s) => <th key={s.key} className="py-2 text-right font-medium">{s.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.label} className="border-b border-border last:border-0">
                    <td className="py-1.5">{d.label}</td>
                    {series.map((s) => <td key={s.key} className="tabular py-1.5 text-right">{Number(d[s.key] ?? 0).toLocaleString()}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="animate-fade-in" style={{ height }}>{children}</div>
        )}
      </div>
    </section>
  );
}

export function ColumnChart({
  title, description, data, series, height = 260, stacked, valueFormat, className, empty,
}: {
  title: string; description?: ReactNode; data: Datum[]; series: Series[]; height?: number; stacked?: boolean;
  valueFormat?: (v: number) => string; className?: string; empty?: string;
}) {
  const multi = series.length > 1;
  const drawIn = useDrawIn();
  return (
    <ChartFrame title={title} description={description} data={data} series={series} height={height} className={className} empty={empty}>
      <ResponsiveContainer width="100%" height="100%">
        <RBarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact.format(v)} allowDecimals={false} width={44} />
          <Tooltip cursor={{ fill: "var(--surface-muted)" }} content={(p) => <TooltipBox {...(p as TooltipContentProps<number, string>)} valueFormat={valueFormat} />} />
          {multi && <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 13, color: "var(--muted-foreground)", paddingTop: 4 }} />}
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color ?? SERIES[i]}
              maxBarSize={24}
              stackId={stacked ? "a" : undefined}
              radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : 0) : [4, 4, 0, 0]}
              stroke={stacked ? "var(--chart-surface)" : undefined}
              strokeWidth={stacked ? 1 : 0}
              {...drawIn(stacked ? 0 : i)}
            />
          ))}
        </RBarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Ranked horizontal bars (provinces, species). Category labels sit on the axis. */
export function BarList({
  title, description, data, valueLabel, height, className, labelWidth = 130, empty,
}: {
  title: string; description?: ReactNode; data: { label: string; value: number }[]; valueLabel: string; height?: number;
  className?: string; labelWidth?: number; empty?: string;
}) {
  const rows: Datum[] = data.map((d) => ({ label: d.label, value: d.value }));
  const h = height ?? Math.max(160, data.length * 32 + 20);
  const drawIn = useDrawIn();
  return (
    <ChartFrame title={title} description={description} data={rows} series={[{ key: "value", label: valueLabel }]} height={h} className={className} empty={empty}>
      <ResponsiveContainer width="100%" height="100%">
        <RBarChart data={rows} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact.format(v)} allowDecimals={false} />
          <YAxis type="category" dataKey="label" tick={{ ...tick, fill: "var(--muted-foreground)", fontSize: 13 }} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} width={labelWidth} interval={0} />
          <Tooltip cursor={{ fill: "var(--surface-muted)" }} content={(p) => <TooltipBox {...(p as TooltipContentProps<number, string>)} />} />
          <Bar
            dataKey="value"
            name={valueLabel}
            fill={SERIES[0]}
            maxBarSize={20}
            radius={[0, 4, 4, 0]}
            {...drawIn()}
            label={{ position: "right", fill: "var(--muted-foreground)", fontSize: 12, formatter: (v: unknown) => compact.format(Number(v)) }}
          />
        </RBarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function TrendChart({
  title, description, data, series, height = 260, valueFormat, className, empty,
}: {
  title: string; description?: ReactNode; data: Datum[]; series: Series[]; height?: number;
  valueFormat?: (v: number) => string; className?: string; empty?: string;
}) {
  const multi = series.length > 1;
  const drawIn = useDrawIn();
  return (
    <ChartFrame title={title} description={description} data={data} series={series} height={height} className={className} empty={empty}>
      <ResponsiveContainer width="100%" height="100%">
        <RLineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact.format(v)} allowDecimals={false} width={44} />
          <Tooltip cursor={{ stroke: "var(--chart-axis)", strokeWidth: 1 }} content={(p) => <TooltipBox {...(p as TooltipContentProps<number, string>)} valueFormat={valueFormat} />} />
          {multi && <Legend iconType="plainline" iconSize={14} wrapperStyle={{ fontSize: 13, color: "var(--muted-foreground)", paddingTop: 4 }} />}
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color ?? SERIES[i]}
              strokeWidth={2}
              strokeLinecap="round"
              dot={data.length <= 16 ? { r: 3.5, strokeWidth: 2, stroke: "var(--chart-surface)", fill: s.color ?? SERIES[i] } : false}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--chart-surface)" }}
              {...drawIn(i)}
            />
          ))}
        </RLineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
