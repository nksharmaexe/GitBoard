import { useEffect, useMemo, useRef, useState } from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { Contributions, Repo } from "@/lib/github"

/* ---------- contribution heatmap ---------- */
export function Heatmap({ data }: { data: Contributions }) {
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth }, [data])
  const days = data.weeks.flat()
  const cuts = useMemo(() => {
    const nz = days.map((d) => d.contributionCount).filter(Boolean).sort((a, b) => a - b)
    const q = (f: number) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(nz.length * f))] : 1)
    return [q(0.25), q(0.5), q(0.75)]
  }, [days])
  const level = (c: number) => (c === 0 ? 0 : c <= cuts[0] ? 1 : c <= cuts[1] ? 2 : c <= cuts[2] ? 3 : 4)

  const S = 14, top = 18, left = 30
  const W = left + data.weeks.length * S, H = top + 7 * S
  let lastMonth = -1
  const months: { x: number; label: string }[] = []
  data.weeks.forEach((w, i) => {
    const d = new Date(w[0].date + "T00:00")
    const prev = months[months.length - 1]
    if (d.getMonth() !== lastMonth && i < data.weeks.length - 2 && (!prev || left + i * S - prev.x >= 3 * S)) {
      months.push({ x: left + i * S, label: d.toLocaleString(undefined, { month: "short" }) })
      lastMonth = d.getMonth()
    } else if (d.getMonth() !== lastMonth && prev && i < 3) {
      prev.label = d.toLocaleString(undefined, { month: "short" }); prev.x = left + i * S; lastMonth = d.getMonth()
    }
  })

  return (
    <div className="relative min-w-0">
      <div ref={scroller} className="overflow-x-auto pb-1">
        <svg width={W} height={H} role="img" aria-label={`${data.total} contributions in the last year`} className="block">
          {months.map((m) => (
            <text key={m.x} x={m.x} y={11} fontSize={10} className="fill-muted-foreground">{m.label}</text>
          ))}
          {["Mon", "Wed", "Fri"].map((d, i) => (
            <text key={d} x={0} y={top + (i * 2 + 1) * S + 10} fontSize={10} className="fill-muted-foreground">{d}</text>
          ))}
          {data.weeks.map((w, wi) =>
            w.map((d) => (
              <rect
                key={d.date}
                x={left + wi * S}
                y={top + d.weekday * S}
                width={S - 2}
                height={S - 2}
                rx={3}
                fill={`var(--heat-${level(d.contributionCount)})`}
                className="cursor-default stroke-foreground/0 hover:stroke-foreground"
                strokeWidth={1}
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement!.parentElement!.parentElement as HTMLElement).getBoundingClientRect()
                  setHover({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    text: `${d.contributionCount} contribution${d.contributionCount === 1 ? "" : "s"} · ${new Date(d.date + "T00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}`,
                  })
                }}
                onMouseLeave={() => setHover(null)}
              />
            )),
          )}
        </svg>
      </div>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background shadow"
          style={{ left: hover.x + 12, top: hover.y - 34 }}
        >
          {hover.text}
        </div>
      )}
      <div className="mt-2 flex items-center justify-end gap-1 text-xs text-muted-foreground">
        Less
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="size-3 rounded-[3px]" style={{ background: `var(--heat-${i})` }} />
        ))}
        More
      </div>
    </div>
  )
}

/* ---------- contributions per month ---------- */
const monthlyConfig = { count: { label: "Contributions", color: "var(--series-1)" } } satisfies ChartConfig

export function MonthlyChart({ data }: { data: Contributions }) {
  const rows = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of data.weeks.flat()) {
      const k = d.date.slice(0, 7)
      m.set(k, (m.get(k) || 0) + d.contributionCount)
    }
    return [...m.entries()].slice(-12).map(([k, count]) => ({
      month: new Date(k + "-01T00:00").toLocaleString(undefined, { month: "short" }),
      full: new Date(k + "-01T00:00").toLocaleString(undefined, { month: "long", year: "numeric" }),
      count,
    }))
  }, [data])

  return (
    <ChartContainer config={monthlyConfig} className="aspect-auto h-[180px] w-full">
      <BarChart data={rows} margin={{ left: 0, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
        <YAxis tickLine={false} axisLine={false} fontSize={11} width={40} allowDecimals={false} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={<ChartTooltipContent labelFormatter={(_, p) => p?.[0]?.payload?.full} />}
        />
        <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  )
}

/* ---------- languages ---------- */
export function LanguageBreakdown({ repos }: { repos: Repo[] }) {
  const rows = useMemo(() => {
    const counts: Record<string, number> = {}
    repos.filter((r) => !r.fork && r.language).forEach((r) => (counts[r.language!] = (counts[r.language!] || 0) + 1))
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1])
    const top = sorted.slice(0, 6).map(([l, c], i) => ({ name: l, count: c, color: `var(--series-${i + 1})` }))
    const rest = sorted.slice(6).reduce((a, x) => a + x[1], 0)
    if (rest) top.push({ name: "Other", count: rest, color: "var(--series-other)" })
    return top
  }, [repos])
  const total = rows.reduce((a, r) => a + r.count, 0)
  if (!total) return <p className="py-6 text-center text-sm text-muted-foreground">No language data yet</p>

  return (
    <div className="space-y-4">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {rows.map((r) => (
          <div key={r.name} style={{ flex: r.count, background: r.color }} title={`${r.name}: ${r.count} repos (${Math.round((r.count / total) * 100)}%)`} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />
            <span className="truncate">{r.name}</span>
            <span className="ml-auto text-muted-foreground tabular-nums">{Math.round((r.count / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
