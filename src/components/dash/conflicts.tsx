import { useEffect, useState } from "react"
import { AlertOctagon, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, ExternalLink, FileCode2, FileX2, GitBranch, GitMerge, Info, Loader2, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { highlightLines, langFromPath } from "@/lib/highlight"
import { ago, fetchConflicts, type ConflictFile, type ConflictReport, type DiffHunk, type PullRequest } from "@/lib/github"
import { CodeLine } from "./feedback"
import { SectionError } from "./items"

/* ---------- one side of a clash ---------- */
function HunkView({ hunks, lang }: { hunks: DiffHunk[]; lang: string | null }) {
  return (
    <div className="code max-h-[28rem] overflow-auto py-1 font-mono text-[11px] leading-5 sm:text-xs">
      <div className="w-max min-w-full">
      {hunks.map((h, hi) => {
        const html = highlightLines(h.lines.map((l) => l.slice(1)), lang)
        let oldLn = h.oldStart
        return (
          <div key={hi}>
            {hi > 0 && <div className="my-1 border-t border-dashed" />}
            {h.header && <div className="sticky left-0 w-fit px-3 py-0.5 whitespace-pre text-muted-foreground/70">@@ {h.header}</div>}
            {h.lines.map((l, i) => {
              const sign = l[0] === "+" || l[0] === "-" ? l[0] : " "
              const n = sign === "+" ? null : oldLn++
              return (
                <CodeLine key={i} html={html[i]} n={n} sign={sign}
                  className={sign === "+" ? "bg-[color:var(--status-good)]/12" : sign === "-" ? "bg-[color:var(--status-critical)]/10" : "opacity-60"} />
              )
            })}
          </div>
        )
      })}
      </div>
    </div>
  )
}

function Side({ title, branch, hunks, lang, tone }: { title: string; branch: string; hunks: DiffHunk[]; lang: string | null; tone: "ours" | "theirs" }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-md border">
      <div className={cn("flex items-center gap-1.5 border-b px-3 py-1.5 text-xs", tone === "ours" ? "bg-[color:var(--series-1)]/8" : "bg-muted/60")}>
        <GitBranch className="size-3" style={{ color: tone === "ours" ? "var(--series-1)" : undefined }} />
        <span className="font-medium">{title}</span>
        <code className="truncate text-muted-foreground">{branch}</code>
      </div>
      {hunks.length ? <HunkView hunks={hunks} lang={lang} /> : <p className="px-3 py-2 text-xs text-muted-foreground">No line changes</p>}
    </div>
  )
}

/* ---------- a file ---------- */
const REASON = {
  overlap: { label: "Likely conflict", icon: AlertOctagon, color: "var(--status-critical)" },
  deleted: { label: "Deleted on one side", icon: FileX2, color: "var(--status-critical)" },
  both: { label: "Changed on both sides", icon: Info, color: "var(--muted-foreground)" },
} as const

function FileBlock({ f, r, open, onToggle }: { f: ConflictFile; r: ConflictReport; open: boolean; onToggle: () => void }) {
  const lang = langFromPath(f.path)
  const R = REASON[f.reason]
  return (
    <div className={cn("min-w-0 rounded-lg border", f.reason !== "both" && "border-l-4 border-l-[color:var(--status-critical)]")}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex w-full min-w-0 flex-wrap items-center gap-2 p-2.5 text-left sm:p-3">
        {open ? <ChevronDown className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
        <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-mono text-xs sm:text-sm">{f.path}</span>
        <Badge variant="outline" className="gap-1 font-normal"><R.icon className="size-3" style={{ color: R.color }} />{R.label}</Badge>
        {f.pairs.length > 1 && <span className="text-xs text-muted-foreground">{f.pairs.length} places</span>}
      </button>
      {open && (
        <div className="space-y-3 border-t p-2.5 sm:p-3">
          {f.reason === "deleted" && (
            <p className="text-sm text-muted-foreground">
              {f.oursStatus === "removed"
                ? <>You deleted this file, but <code>{r.base}</code> changed it since you branched.</>
                : <>This file was deleted on <code>{r.base}</code>, but your branch changed it. Keep your version or drop it.</>}
            </p>
          )}
          {f.reason === "both" && (
            <p className="text-sm text-muted-foreground">Both branches changed this file in different places, so git can usually merge it without help.</p>
          )}
          {f.patchMissing && <p className="text-sm text-muted-foreground">GitHub didn’t send the diff for this file (too large or binary). Check it locally.</p>}

          {f.pairs.map((p, i) => (
            <div key={i} className="space-y-1.5">
              {f.pairs.length > 1 && <div className="text-xs text-muted-foreground">Place {i + 1} · around line {Math.floor(p.ours[0].span![0] / 2)}</div>}
              <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
                <Side title="Your branch" branch={r.head} hunks={p.ours} lang={lang} tone="ours" />
                <Side title="Since you branched" branch={r.base} hunks={p.theirs} lang={lang} tone="theirs" />
              </div>
            </div>
          ))}
          {f.reason === "both" && (
            <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
              <Side title="Your branch" branch={r.head} hunks={f.ours} lang={lang} tone="ours" />
              <Side title="Since you branched" branch={r.base} hunks={f.theirs} lang={lang} tone="theirs" />
            </div>
          )}

          {f.commits.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Changed on <code>{r.base}</code> by</div>
              <ul className="space-y-1">
                {f.commits.map((c) => (
                  <li key={c.sha} className="flex min-w-0 items-center gap-2 text-sm">
                    <Avatar className="size-5">
                      {c.author && <AvatarImage src={c.author.avatarUrl} alt={c.author.login} />}
                      <AvatarFallback className="text-[9px]">{(c.author?.login ?? c.authorName ?? "?").slice(0, 2)}</AvatarFallback>
                    </Avatar>
                    <span className="shrink-0 font-medium">{c.author?.login ?? c.authorName}</span>
                    <a href={c.url} target="_blank" rel="noopener" className="min-w-0 truncate hover:underline">{c.message}</a>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ago(c.date)}</span>
                    <a href={c.url} target="_blank" rel="noopener" className="hidden shrink-0 font-mono text-xs text-muted-foreground hover:underline sm:inline">{c.sha.slice(0, 7)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------- fix instructions ---------- */
function FixSteps({ r }: { r: ConflictReport }) {
  const [copied, setCopied] = useState(false)
  const isFork = !r.headLabel.startsWith(r.repo.split("/")[0] + ":")
  const cmds = [
    "git fetch origin",
    `git checkout ${r.head}`,
    `git merge origin/${r.base}`,
    "# fix the conflicted files, then:",
    "git add -A && git commit",
    "git push",
  ].join("\n")
  const copy = () => {
    navigator.clipboard?.writeText(cmds.split("\n").filter((l) => !l.startsWith("#")).join("\n")).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 1500)
    }, () => {})
  }
  return (
    <div className="rounded-lg border bg-muted/30">
      <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-medium">
        <GitMerge className="size-4 text-muted-foreground" />
        How to fix it locally
        <Button variant="ghost" size="xs" className="ml-auto" onClick={copy}>{copied ? <><Check />Copied</> : <><Copy />Copy</>}</Button>
      </div>
      <pre className="overflow-x-auto px-3 py-2 font-mono text-xs leading-5">{cmds}</pre>
      {isFork && <p className="border-t px-3 py-2 text-xs text-muted-foreground">This PR comes from a fork ({r.headLabel}); fetch from that remote instead of origin for the branch.</p>}
    </div>
  )
}

/* ---------- view ---------- */
export function ConflictsView({ prKey, prs, token, onBack }: { prKey: string; prs: PullRequest[]; token: string; onBack: () => void }) {
  const parts = prKey.split("/")
  const repo = parts.slice(0, 2).join("/"), number = Number(parts[2])
  const pr = prs.find((p) => p.repository.nameWithOwner === repo && p.number === number)
  const [report, setReport] = useState<ConflictReport | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let live = true
    setLoading(true); setError(null)
    fetchConflicts(token, repo, number).then(
      (r) => { if (!live) return; setReport(r); setOpen(new Set(r.files.filter((f) => f.reason !== "both").map((f) => f.path))) },
      (e) => live && setError(e),
    ).finally(() => live && setLoading(false))
    return () => { live = false }
  }, [token, repo, number, nonce])

  const toggle = (p: string) => setOpen((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n })
  const clashes = report?.files.filter((f) => f.reason !== "both") ?? []
  const others = report?.files.filter((f) => f.reason === "both") ?? []
  const url = report?.url ?? pr?.url ?? `https://github.com/${repo}/pull/${number}`

  return (
    <Card className="min-w-0">
      <CardHeader className="border-b">
        <div className="col-start-1 mb-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Button variant="ghost" size="xs" className="-ml-2" onClick={onBack}><ChevronLeft />Back</Button>
          <span>Merge conflicts</span>
        </div>
        <CardTitle className="col-start-1 text-lg leading-snug">
          <a href={url} target="_blank" rel="noopener" className="hover:underline">{pr?.title ?? `${repo} #${number}`}</a>
        </CardTitle>
        <CardDescription className="col-start-1 space-y-1">
          <div>{repo} #{number}</div>
          {report && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <code className="rounded bg-muted px-1 text-foreground">{report.head}</code>
              is <b className="font-medium text-foreground tabular-nums">{report.behindBy}</b> commit{report.behindBy === 1 ? "" : "s"} behind
              <code className="rounded bg-muted px-1 text-foreground">{report.base}</code>
              {report.mergeBase.date && <span>· branched off {ago(report.mergeBase.date)}</span>}
            </div>
          )}
        </CardDescription>
        <CardAction className="flex gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setNonce(nonce + 1)} disabled={loading} aria-label="Check again">
            {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}<span className="hidden sm:inline">Check again</span>
          </Button>
          <Button size="sm" asChild className="hidden sm:inline-flex"><a href={url + "/conflicts"} target="_blank" rel="noopener">Resolve on GitHub <ExternalLink /></a></Button>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-4">
        {error ? <SectionError error={error} /> : !report ? (
          <div className="space-y-3"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>
        ) : (
          <>
            {report.mergeable === true && (
              <div className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                <Check className="size-4" style={{ color: "var(--status-good)" }} />
                GitHub now says this PR has no conflicts. The list below shows files both branches changed.
              </div>
            )}
            <div className="text-sm">
              {clashes.length
                ? <><b className="font-semibold">{clashes.length} file{clashes.length === 1 ? "" : "s"}</b> likely conflict{clashes.length === 1 ? "s" : ""}</>
                : "No overlapping edits found in the diffs"}
              {others.length > 0 && <span className="text-muted-foreground"> · {others.length} more changed on both sides, probably merge cleanly</span>}
              <p className="mt-1 text-xs text-muted-foreground">
                Worked out by comparing what each branch changed since <code>{report.mergeBase.sha.slice(0, 7)}</code>. Git decides for sure when you merge.
                {report.truncated && " One of the diffs has over 300 files, so some may be missing."}
              </p>
            </div>

            {clashes.map((f) => <FileBlock key={f.path} f={f} r={report} open={open.has(f.path)} onToggle={() => toggle(f.path)} />)}

            <FixSteps r={report} />
            <Button asChild size="sm" className="w-full sm:hidden"><a href={url + "/conflicts"} target="_blank" rel="noopener">Resolve on GitHub <ExternalLink /></a></Button>

            {others.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Changed on both sides, no overlap</div>
                {others.map((f) => <FileBlock key={f.path} f={f} r={report} open={open.has(f.path)} onToggle={() => toggle(f.path)} />)}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
