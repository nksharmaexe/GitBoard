import { useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowDownUp, Check, ChevronDown, CircleCheck, ExternalLink, Eye, FileEdit, FolderGit2, GitMerge, GitPullRequest,
  GitPullRequestClosed, Loader2, AtSign, EyeOff, PenLine, Search, SearchX, ShieldCheck, X, Layers,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import {
  DEFAULT_PR_FILTERS, compact, prSearchQuery, searchPrs,
  type PrFilters, type PrRole, type PrSearchPage, type PrStateFilter, type PullRequest, type Repo,
} from "@/lib/github"
import { PrRow, SectionError } from "./items"
import type { useHidden } from "@/lib/hidden"

/* ---------- option lists ---------- */
const ROLES: { id: PrRole; label: string; short: string; icon: React.ElementType }[] = [
  { id: "author", label: "Created by me", short: "Mine", icon: PenLine },
  { id: "review-requested", label: "Review requested", short: "To review", icon: Eye },
  { id: "reviewed-by", label: "Reviewed by me", short: "Reviewed", icon: ShieldCheck },
  { id: "mentions", label: "Mentioning me", short: "Mentions", icon: AtSign },
]
const STATES: { id: PrStateFilter; label: string; icon: React.ElementType; color: string }[] = [
  { id: "open", label: "Open", icon: GitPullRequest, color: "var(--pr-open)" },
  { id: "merged", label: "Merged", icon: GitMerge, color: "var(--pr-merged)" },
  { id: "closed", label: "Closed", icon: GitPullRequestClosed, color: "var(--pr-closed)" },
  { id: "all", label: "All", icon: Layers, color: "var(--muted-foreground)" },
]
const REVIEW: Record<PrFilters["review"], string> = { "": "Any review", approved: "Approved", changes_requested: "Changes requested", required: "Review required", none: "No reviews yet" }
const CHECKS: Record<PrFilters["checks"], string> = { "": "Any checks", success: "Passing", failure: "Failing", pending: "Running" }
const DRAFT: Record<PrFilters["draft"], string> = { "": "Drafts included", false: "Ready for review", true: "Drafts only" }
const SORT: Record<PrFilters["sort"], string> = { "updated-desc": "Recently updated", "created-desc": "Newest", "created-asc": "Oldest", "comments-desc": "Most discussed" }

/* ---------- small pieces ---------- */
function FilterMenu<K extends string>({ icon: Icon, label, value, options, onChange, active }: {
  icon: React.ElementType; label: string; value: K; options: Record<K, string>; onChange: (v: K) => void; active: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm"
          className={cn("shrink-0 gap-1.5 font-normal", active && "border-[color:var(--series-1)]/50 bg-[color:var(--series-1)]/8 text-foreground")}>
          <Icon className="text-muted-foreground" />
          <span className="text-muted-foreground">{label}</span>
          {active && <span className="max-w-32 truncate font-medium">{options[value]}</span>}
          <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as K)}>
          {(Object.keys(options) as K[]).map((k) => <DropdownMenuRadioItem key={k || "any"} value={k}>{options[k]}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function RepoMenu({ repos, value, onChange }: { repos: string[]; value: string | null; onChange: (v: string | null) => void }) {
  const [q, setQ] = useState("")
  const shown = useMemo(() => repos.filter((r) => r.toLowerCase().includes(q.toLowerCase())).slice(0, 60), [repos, q])
  return (
    <DropdownMenu onOpenChange={(o) => !o && setQ("")}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm"
          className={cn("shrink-0 gap-1.5 font-normal", value && "border-[color:var(--series-1)]/50 bg-[color:var(--series-1)]/8 text-foreground")}>
          <FolderGit2 className="text-muted-foreground" />
          <span className="text-muted-foreground">Repository</span>
          {value && <span className="max-w-40 truncate font-medium">{value.split("/")[1]}</span>}
          <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-0">
        <div className="border-b p-1.5">
          <Input
            autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a repository…"
            // keep typing in the box instead of letting the menu jump to items
            onKeyDown={(e) => { if (e.key !== "Escape" && e.key !== "ArrowDown") e.stopPropagation() }}
            className="h-8"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          <DropdownMenuRadioGroup value={value ?? ""} onValueChange={(v) => onChange(v || null)}>
            {!q && <DropdownMenuRadioItem value="">All repositories</DropdownMenuRadioItem>}
            {shown.map((r) => (
              <DropdownMenuRadioItem key={r} value={r} className="gap-1">
                <span className="truncate text-muted-foreground">{r.split("/")[0]}/</span><span className="truncate font-medium">{r.split("/")[1]}</span>
              </DropdownMenuRadioItem>
            ))}
            {!shown.length && <p className="px-2 py-6 text-center text-sm text-muted-foreground">No repository matches “{q}”</p>}
          </DropdownMenuRadioGroup>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Chip({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pr-1 pl-2.5 text-xs">
      {children}
      <button onClick={onClear} aria-label="Remove filter" className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3" /></button>
    </span>
  )
}

/* ---------- explorer ---------- */
export function PrExplorer({ token, login, repos, filters, setFilters, loadedAt, onOpenFeedback, onOpenConflicts, hidden }: {
  token: string; login: string; repos: Repo[]; loadedAt: Date
  /** shared with the Overview: hiding a PR here hides it there too */
  hidden: ReturnType<typeof useHidden>
  filters: PrFilters; setFilters: (f: PrFilters) => void
  onOpenFeedback: (id: string) => void; onOpenConflicts: (pr: PullRequest) => void
}) {
  const set = (patch: Partial<PrFilters>) => setFilters({ ...filters, ...patch })

  // the search box updates the query 350 ms after you stop typing
  const [text, setText] = useState(filters.text)
  useEffect(() => setText(filters.text), [filters.text])
  useEffect(() => {
    if (text === filters.text) return
    const id = setTimeout(() => set({ text }), 350)
    return () => clearTimeout(id)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const [page, setPage] = useState<PrSearchPage | null>(null)
  const [counts, setCounts] = useState<PrSearchPage["counts"]>(null)
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const key = JSON.stringify(filters)
  useEffect(() => {
    let live = true
    setLoading(true); setError(null)
    searchPrs(token, login, filters).then(
      (p) => { if (live) { setPage(p); setCounts(p.counts) } },
      (e) => live && setError(e),
    ).finally(() => live && setLoading(false))
    return () => { live = false }
  }, [key, token, login, loadedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = async () => {
    if (!page?.cursor || more) return
    setMore(true)
    try {
      const next = await searchPrs(token, login, filters, page.cursor, false)
      setPage({ ...next, items: [...page.items, ...next.items.filter((n) => !page.items.some((p) => p.id === n.id))], counts: page.counts })
    } catch (e) { setError(e as Error) }
    setMore(false)
  }

  // "/" jumps to the search box
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      e.preventDefault(); searchRef.current?.focus()
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [])

  const [showHidden, setShowHidden] = useState(false)
  const shown = page?.items.filter((p) => !hidden.isHidden(p)) ?? []
  const hiddenHere = page?.items.filter((p) => hidden.isHidden(p)) ?? []
  // a hide "until something changes" ends once GitHub reports a newer update
  useEffect(() => { if (page) hidden.prune(page.items) }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  const repoNames = useMemo(() => {
    const seen = new Set(repos.map((r) => r.full_name))
    page?.items.forEach((p) => seen.add(p.repository.nameWithOwner))
    return [...seen].sort((a, b) => a.localeCompare(b))
  }, [repos, page])

  const chips: { label: React.ReactNode; clear: Partial<PrFilters> }[] = []
  if (filters.repo) chips.push({ label: <><FolderGit2 className="size-3 text-muted-foreground" />{filters.repo}</>, clear: { repo: null } })
  if (filters.review) chips.push({ label: <><CircleCheck className="size-3 text-muted-foreground" />{REVIEW[filters.review]}</>, clear: { review: "" } })
  if (filters.checks) chips.push({ label: <><ShieldCheck className="size-3 text-muted-foreground" />Checks {CHECKS[filters.checks].toLowerCase()}</>, clear: { checks: "" } })
  if (filters.draft) chips.push({ label: <><FileEdit className="size-3 text-muted-foreground" />{DRAFT[filters.draft]}</>, clear: { draft: "" } })
  if (filters.text) chips.push({ label: <><Search className="size-3 text-muted-foreground" />“{filters.text}”</>, clear: { text: "" } })
  const filtered = chips.length > 0
  const total = counts ? counts.open + counts.merged + counts.closed : null
  const countOf = (s: PrStateFilter) => (counts ? (s === "all" ? total! : counts[s]) : null)
  const role = ROLES.find((r) => r.id === filters.role)!
  const githubUrl = `https://github.com/pulls?q=${encodeURIComponent(prSearchQuery(login, filters))}`

  return (
    <div className="space-y-4">
      {/* who: role switcher */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid w-full grid-cols-4 gap-0.5 rounded-xl border bg-muted/40 p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Whose pull requests">
          {ROLES.map((r) => (
            <button
              key={r.id} role="tab" aria-selected={filters.role === r.id}
              onClick={() => set({ role: r.id })}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] whitespace-nowrap text-muted-foreground transition-all sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-sm",
                filters.role === r.id ? "bg-background font-medium text-foreground shadow-sm ring-1 ring-border" : "hover:text-foreground",
              )}
            >
              <r.icon className="size-4 shrink-0" />
              <span className="hidden sm:inline">{r.label}</span><span className="sm:hidden">{r.short}</span>
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" asChild className="ml-auto hidden text-muted-foreground sm:inline-flex">
          <a href={githubUrl} target="_blank" rel="noopener noreferrer">Open this search on GitHub <ExternalLink /></a>
        </Button>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        {/* search + filters */}
        <div className="space-y-3 border-b bg-muted/20 p-3 sm:p-4">
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
            <div className="relative min-w-0 flex-1 xl:min-w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef} value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") set({ text }); if (e.key === "Escape") { setText(""); set({ text: "" }) } }}
                placeholder="Search titles and descriptions…" aria-label="Search pull requests"
                className="h-9 bg-background pr-16 pl-9"
              />
              {text ? (
                <button onClick={() => { setText(""); set({ text: "" }) }} aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
              ) : (
                <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground sm:block">/</kbd>
              )}
            </div>
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 xl:flex-nowrap">
              <RepoMenu repos={repoNames} value={filters.repo} onChange={(repo) => set({ repo })} />
              <FilterMenu icon={CircleCheck} label="Review" value={filters.review} options={REVIEW} active={!!filters.review} onChange={(review) => set({ review })} />
              <FilterMenu icon={ShieldCheck} label="Checks" value={filters.checks} options={CHECKS} active={!!filters.checks} onChange={(checks) => set({ checks })} />
              <FilterMenu icon={FileEdit} label="Draft" value={filters.draft} options={DRAFT} active={!!filters.draft} onChange={(draft) => set({ draft })} />
              <FilterMenu icon={ArrowDownUp} label="Sort" value={filters.sort} options={SORT} active={filters.sort !== "updated-desc"} onChange={(sort) => set({ sort })} />
            </div>
          </div>

          {/* state with counts */}
          <div className="flex flex-wrap items-center gap-x-0.5 gap-y-2 sm:gap-x-1">
            {STATES.map((s) => {
              const n = countOf(s.id)
              const on = filters.state === s.id
              return (
                <button key={s.id} onClick={() => set({ state: s.id })} aria-pressed={on}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm transition-colors sm:px-3",
                    on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}>
                  <s.icon className="size-3.5" style={on ? undefined : { color: s.color }} />
                  {s.label}
                  <span className={cn("tabular-nums", on ? "opacity-70" : "")}>{n == null ? "·" : compact(n)}</span>
                </button>
              )
            })}
            {filtered && (
              <div className="flex w-full flex-wrap items-center gap-1.5 pt-1 sm:ml-auto sm:w-auto sm:pt-0">
                {chips.map((c, i) => <Chip key={i} onClear={() => set(c.clear)}>{c.label}</Chip>)}
                <Button variant="ghost" size="xs" onClick={() => { setText(""); setFilters({ ...DEFAULT_PR_FILTERS, role: filters.role, state: filters.state }) }}>Clear all</Button>
              </div>
            )}
          </div>
        </div>

        {/* results */}
        <CardContent className={cn("relative p-1.5 transition-opacity sm:p-2", loading && page && "opacity-60")}>
          {loading && page && <Loader2 className="absolute top-3 right-4 size-4 animate-spin text-muted-foreground" />}
          {error ? <div className="p-3"><SectionError error={error} /></div>
            : !page ? (
              <div className="space-y-1 p-1">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
            ) : page.items.length ? (
              <>
                {shown.length > 0 ? (
                  <ul className="divide-y divide-border/60">
                    {shown.map((p) => (
                      <PrRow key={p.id} pr={p} showAuthor={filters.role !== "author"} onHide={hidden.hide}
                        onOpenFeedback={filters.role === "author" ? onOpenFeedback : undefined} onOpenConflicts={onOpenConflicts} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-8 text-center text-sm text-muted-foreground">Every PR here is hidden.</p>
                )}
                {hiddenHere.length > 0 && (
                  <div className="mx-1.5 mt-1 border-t pt-2 pb-1">
                    <button onClick={() => setShowHidden(!showHidden)} aria-expanded={showHidden}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                      <EyeOff className="size-3.5" />{hiddenHere.length} hidden · {showHidden ? "hide them" : "show"}
                    </button>
                    {showHidden && (
                      <ul className="mt-1 divide-y divide-border/60">
                        {hiddenHere.map((p) => (
                          <PrRow key={p.id} pr={p} showAuthor={filters.role !== "author"} hiddenMode={hidden.modeOf(p)} onUnhide={(pr) => hidden.unhide(pr.id)} />
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
                <div className="rounded-full bg-muted p-3"><SearchX className="size-6 text-muted-foreground" /></div>
                <div>
                  <p className="font-medium">No {filters.state === "all" ? "" : STATES.find((s) => s.id === filters.state)!.label.toLowerCase() + " "}pull requests</p>
                  <p className="text-sm text-muted-foreground">{filtered ? "Nothing matches these filters." : `Nothing in “${role.label}” yet.`}</p>
                </div>
                {filtered && <Button variant="outline" size="sm" onClick={() => { setText(""); setFilters({ ...DEFAULT_PR_FILTERS, role: filters.role, state: filters.state }) }}>Clear filters</Button>}
              </div>
            )}
        </CardContent>

        {page && page.items.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
            <span className="tabular-nums">Showing {page.items.length.toLocaleString()} of {page.total.toLocaleString()}{hiddenHere.length ? ` · ${hiddenHere.length} hidden` : ""}</span>
            {page.total > 1000 && <span className="text-xs">(GitHub search stops at 1,000)</span>}
            {page.hasMore && (
              <Button variant="outline" size="sm" className="ml-auto" onClick={loadMore} disabled={more}>
                {more ? <Loader2 className="animate-spin" /> : <ChevronDown />}Load 30 more
              </Button>
            )}
            {!page.hasMore && page.items.length > 5 && <span className="ml-auto inline-flex items-center gap-1 text-xs"><Check className="size-3.5" />That’s all of them</span>}
          </div>
        )}
      </Card>
      {counts && !loading && <p className="sr-only" aria-live="polite">{page?.total ?? 0} pull requests</p>}
    </div>
  )
}
