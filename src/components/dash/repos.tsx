import { useMemo, useState } from "react"
import { ArrowDown, ArrowUp, GitFork, Lock, Search, Star, Archive } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ago, compact, type Repo } from "@/lib/github"

type SortKey = "name" | "language" | "stargazers_count" | "forks_count" | "open_issues_count" | "pushed_at"
const COLS: { key: SortKey; label: string; numeric?: boolean; hide?: string }[] = [
  { key: "name", label: "Repository" },
  { key: "language", label: "Language", hide: "hidden sm:table-cell" },
  { key: "stargazers_count", label: "Stars", numeric: true },
  { key: "forks_count", label: "Forks", numeric: true, hide: "hidden md:table-cell" },
  { key: "open_issues_count", label: "Open", numeric: true, hide: "hidden md:table-cell" },
  { key: "pushed_at", label: "Last push", numeric: true },
]

export function ReposTable({ repos, me }: { repos: Repo[]; me: string }) {
  const [q, setQ] = useState("")
  const [filter, setFilter] = useState("active")
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "pushed_at", dir: -1 })

  const langColor = useMemo(() => {
    const counts: Record<string, number> = {}
    repos.filter((r) => !r.fork && r.language).forEach((r) => (counts[r.language!] = (counts[r.language!] || 0) + 1))
    const m: Record<string, string> = {}
    Object.entries(counts).sort((a, b) => b[1] - a[1]).forEach(([l], i) => (m[l] = i < 6 ? `var(--series-${i + 1})` : "var(--series-other)"))
    return m
  }, [repos])

  const rows = useMemo(() => {
    const term = q.toLowerCase()
    return repos
      .filter((r) => {
        switch (filter) {
          case "active": if (r.archived) return false; break
          case "mine": if (r.owner.login !== me || r.archived) return false; break
          case "public": if (r.private || r.archived) return false; break
          case "private": if (!r.private || r.archived) return false; break
          case "fork": if (!r.fork) return false; break
          case "archived": if (!r.archived) return false; break
        }
        return !term || [r.full_name, r.description, r.language, ...(r.topics || [])].join(" ").toLowerCase().includes(term)
      })
      .sort((a, b) => {
        let x: string | number = a[sort.key] ?? "", y: string | number = b[sort.key] ?? ""
        if (typeof x === "string") { x = x.toLowerCase(); y = String(y).toLowerCase() }
        return (x > y ? 1 : x < y ? -1 : 0) * sort.dir
      })
  }, [repos, q, filter, sort, me])

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "name" || key === "language" ? 1 : -1 }))

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-56 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search repositories…" className="pl-8" />
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">All active</SelectItem>
            <SelectItem value="mine">Owned by me</SelectItem>
            <SelectItem value="public">Public</SelectItem>
            <SelectItem value="private">Private</SelectItem>
            <SelectItem value="fork">Forks</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground tabular-nums">{rows.length} of {repos.length}</span>
      </div>
      <div className="max-h-[640px] overflow-auto rounded-lg border">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-background">
            <TableRow>
              {COLS.map((c) => (
                <TableHead key={c.key} className={`${c.numeric ? "text-right" : ""} ${c.hide ?? ""}`}>
                  <button onClick={() => toggle(c.key)} className="inline-flex items-center gap-1 hover:text-foreground">
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-[420px] min-w-40 whitespace-normal">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a href={r.html_url} target="_blank" rel="noopener" className="font-medium hover:underline">
                      {r.owner.login === me ? r.name : r.full_name}
                    </a>
                    {r.private && <Badge variant="outline" className="gap-1 font-normal"><Lock className="size-3" />Private</Badge>}
                    {r.fork && <Badge variant="outline" className="gap-1 font-normal"><GitFork className="size-3" />Fork</Badge>}
                    {r.archived && <Badge variant="outline" className="gap-1 font-normal"><Archive className="size-3" />Archived</Badge>}
                  </div>
                  {r.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{r.description}</p>}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {r.language && (
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2.5 rounded-full" style={{ background: langColor[r.language] ?? "var(--series-other)" }} />
                      {r.language}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.stargazers_count > 0 && <span className="inline-flex items-center gap-1"><Star className="size-3 text-muted-foreground" />{compact(r.stargazers_count)}</span>}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{r.forks_count || ""}</TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{r.open_issues_count || ""}</TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums" title={r.pushed_at ?? ""}>{ago(r.pushed_at)}</TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">No repositories match</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
