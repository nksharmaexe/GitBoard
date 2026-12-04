import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronLeft, GitPullRequest } from "lucide-react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  AlertOctagon, CheckCircle2, ChevronDown, ChevronsDownUp, ChevronsUpDown, ChevronRight, CircleDot, ExternalLink, FileCode2, ImageOff, Reply, Send, HelpCircle, Lightbulb, Loader2, MessageSquare, Sparkles, MessageSquareWarning,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { dedent, highlightLines, langFromFence, langFromPath } from "@/lib/highlight"
import { ago, fetchFeedback, GhError, replyToThread, setThreadResolved, type PrFeedback, type ThreadComment, type PullRequest, type Review, type ReviewState, type ReviewThread } from "@/lib/github"
import { CheckBadge, Empty, ReviewBadge, SectionError } from "./items"

/* ---------- classification ---------- */
export type Kind = "blocking" | "suggestion" | "question" | "comment" | "nit"

const KIND: Record<Kind, { label: string; icon: React.ElementType; color: string; help: string }> = {
  blocking: { label: "Blocking", icon: AlertOctagon, color: "var(--status-critical)", help: "From a “Request changes” review that’s still standing, or marked (blocking)" },
  suggestion: { label: "Suggested change", icon: Sparkles, color: "var(--series-1)", help: "Contains a code suggestion you can apply" },
  question: { label: "Question", icon: HelpCircle, color: "var(--status-warning)", help: "Reviewer asked a question" },
  comment: { label: "Comment", icon: MessageSquare, color: "var(--muted-foreground)", help: "General review comment" },
  nit: { label: "Nit", icon: Lightbulb, color: "var(--muted-foreground)", help: "Marked nit / nitpick / optional / non-blocking" },
}
const ORDER: Kind[] = ["blocking", "suggestion", "question", "comment", "nit"]

const hasSuggestion = (b: string) => /```suggestion\b/i.test(b)

export function classify(t: ReviewThread, latest: Record<string, ReviewState>): { kind: Kind; hasSuggestion: boolean } {
  const first = t.comments.nodes[0]
  const body = first?.body ?? ""
  const sugg = hasSuggestion(body)
  const plain = body.replace(/```[\s\S]*?```/g, "").trim()
  if (/^\W{0,4}(nit|nitpick|minor|optional|non[- ]?blocking)\b/i.test(plain) || /\((non[- ]?blocking|optional|nit)\)/i.test(plain))
    return { kind: "nit", hasSuggestion: sugg }
  if (/\(blocking\)|^\W{0,4}blocking\b|^\W{0,4}must\b/i.test(plain)) return { kind: "blocking", hasSuggestion: sugg }
  const login = first?.author?.login
  if (first?.pullRequestReview?.state === "CHANGES_REQUESTED" && login && latest[login] === "CHANGES_REQUESTED")
    return { kind: "blocking", hasSuggestion: sugg }
  if (sugg) return { kind: "suggestion", hasSuggestion: true }
  if (/\?\s*$/.test(plain)) return { kind: "question", hasSuggestion: false }
  return { kind: "comment", hasSuggestion: false }
}

function KindBadge({ kind }: { kind: Kind }) {
  const k = KIND[kind]
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className={cn("gap-1 font-normal", kind === "blocking" && "border-[color:var(--status-critical)]/40")}>
          <k.icon className="size-3" style={{ color: k.color }} />
          {k.label}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{k.help}</TooltipContent>
    </Tooltip>
  )
}

const STATE_LABEL: Partial<Record<ReviewState, { label: string; icon: React.ElementType; color: string }>> = {
  APPROVED: { label: "Approved", icon: CheckCircle2, color: "var(--status-good)" },
  CHANGES_REQUESTED: { label: "Changes requested", icon: AlertOctagon, color: "var(--status-critical)" },
  COMMENTED: { label: "Commented", icon: MessageSquare, color: "var(--muted-foreground)" },
  DISMISSED: { label: "Dismissed", icon: MessageSquare, color: "var(--muted-foreground)" },
}

/* ---------- code helpers ---------- */
function lineRange(t: ReviewThread) {
  const end = t.line ?? t.originalLine
  const start = t.startLine ?? t.originalStartLine ?? end
  return { start, end }
}
function hunkSlice(t: ReviewThread, hunk: string): { context: string[]; target: string[] } {
  const { start, end } = lineRange(t)
  const n = start && end ? Math.max(1, end - start + 1) : 1
  const drop = t.diffSide === "LEFT" ? "+" : "-"
  const lines = hunk.split("\n").filter((l) => !l.startsWith("@@") && !l.startsWith(drop) && !l.startsWith("\\")).map((l) => l.slice(1))
  const target = lines.slice(-n)
  const context = n < 4 ? lines.slice(Math.max(0, lines.length - n - 3), lines.length - target.length) : []
  return { context, target }
}

export function CodeLine({ html, n, sign, className }: { html: string; n?: number | null; sign?: string; className?: string }) {
  return (
    <div className={cn("flex", className)}>
      <span className="w-9 shrink-0 pr-2 text-right text-muted-foreground/60 select-none sm:w-12 sm:pr-3">{n ?? ""}</span>
      {sign !== undefined && <span className="w-4 shrink-0 text-muted-foreground select-none">{sign}</span>}
      <span className="pr-4 whitespace-pre" dangerouslySetInnerHTML={{ __html: html || " " }} />
    </div>
  )
}

function SuggestionDiff({ before, after, start, lang }: { before: string[]; after: string; start: number | null; lang: string | null }) {
  const [b, a] = dedent(before, after.replace(/\n$/, "").split("\n"))
  const bh = highlightLines(b, lang), ah = highlightLines(a, lang)
  const same = b.join("\n").trim() === a.join("\n").trim()
  return (
    <div className="my-2 overflow-hidden rounded-md border">
      <div className="flex items-center gap-1.5 border-b bg-muted/60 px-3 py-1.5 text-xs font-medium">
        <Sparkles className="size-3" style={{ color: "var(--series-1)" }} />
        Suggested change
        {same && <span className="font-normal text-muted-foreground">· only whitespace differs</span>}
      </div>
      <div className="code overflow-x-auto py-1 font-mono text-[11px] leading-5 sm:text-xs">
        {/* w-max + min-w-full: every row is as wide as the longest line, so row colours reach the end when scrolled */}
        <div className="w-max min-w-full">
          {bh.map((h, i) => <CodeLine key={"b" + i} html={h} sign="-" n={start != null ? start + i : null} className="bg-[color:var(--status-critical)]/10" />)}
          {ah.map((h, i) => <CodeLine key={"a" + i} html={h} sign="+" className="bg-[color:var(--status-good)]/12" />)}
        </div>
      </div>
    </div>
  )
}

function CodeContext({ context, target, end, lang }: { context: string[]; target: string[]; end: number | null; lang: string | null }) {
  if (!target.length) return null
  const [c, t] = dedent(context, target)
  const html = highlightLines([...c, ...t], lang)
  const first = end != null ? end - t.length + 1 : null
  return (
    <div className="code my-2 max-h-96 overflow-auto rounded-md border bg-muted/30 py-1 font-mono text-[11px] leading-5 sm:text-xs">
      <div className="w-max min-w-full">
        {html.map((h, i) => {
          const isTarget = i >= c.length
          const n = first != null ? first - c.length + i : null
          return (
            <CodeLine key={i} html={h} n={n}
              className={isTarget ? "bg-[color:var(--series-1)]/8 shadow-[inset_2px_0_0_var(--series-1)]" : "opacity-55"} />
          )
        })}
      </div>
    </div>
  )
}

/* Images in comments only load from GitHub's own image hosts. Any other host would see the
   reader's IP address (and could track them), so those become a link you can choose to open. */
function githubImage(src: string | undefined) {
  try {
    const u = new URL(src ?? "")
    return u.protocol === "https:" && (u.hostname === "github.com" || u.hostname.endsWith(".githubusercontent.com"))
  } catch { return false }
}
export function CommentImage({ src, alt }: { src?: string; alt?: string }) {
  if (githubImage(src)) return <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" className="my-2 max-w-full rounded-md border" />
  let host = "another site"
  try { host = new URL(src ?? "").hostname || host } catch { /* not a URL */ }
  return (
    <a href={src} target="_blank" rel="noopener noreferrer"
      className="my-1 inline-flex items-center gap-1.5 rounded-md border border-dashed px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
      <ImageOff className="size-3.5" />Image from {host}{alt ? ` · ${alt}` : ""} (not loaded)
    </a>
  )
}

function Body({ body, before, start, lang }: { body: string; before: string[]; start: number | null; lang: string | null }) {
  return (
    <div className="md text-sm">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" />, // eslint-disable-line @typescript-eslint/no-unused-vars
          img: ({ src, alt }) => <CommentImage src={typeof src === "string" ? src : undefined} alt={alt} />,
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const text = String(children ?? "").replace(/\n$/, "")
            const fence = className?.match(/language-([\w+#-]+)/)?.[1]
            if (fence === "suggestion") return <SuggestionDiff before={before} after={text} start={start} lang={lang} />
            if (className || text.includes("\n")) {
              const l = langFromFence(fence) ?? (fence ? null : lang)
              return (
                <pre className="code my-2 overflow-x-auto rounded-md border bg-muted/30 px-3 py-2 font-mono text-xs leading-5">
                  <code dangerouslySetInnerHTML={{ __html: highlightLines(text.split("\n"), l).join("\n") }} />
                </pre>
              )
            }
            return <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{children}</code>
          },
        }}
      >
        {body}
      </Markdown>
    </div>
  )
}

function Person({ a, size = "size-6" }: { a: { login: string; avatarUrl: string } | null; size?: string }) {
  return (
    <Avatar className={size}>
      <AvatarImage src={a?.avatarUrl} alt={a?.login} />
      <AvatarFallback className="text-[10px]">{(a?.login ?? "?").slice(0, 2)}</AvatarFallback>
    </Avatar>
  )
}

/* ---------- thread ---------- */
/** One-line plain-text preview of a comment for the collapsed state. */
function preview(body: string) {
  const text = body
    .replace(/```suggestion[\s\S]*?```/g, " [suggested change] ")
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/[#>*_`~]|\[(.*?)\]\(.*?\)/g, (m, link) => link ?? "")
    .replace(/\s+/g, " ")
    .trim()
  return text || "(no text)"
}

function CollapseToggle({ collapsed, onToggle, label }: { collapsed: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onToggle() }}
      aria-expanded={!collapsed}
      aria-label={`${collapsed ? "Expand" : "Collapse"} ${label}`}
      className="-m-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
    </button>
  )
}

/* ---------- reply / resolve ---------- */
export interface ThreadActions {
  reply: (t: ReviewThread, body: string, resolve: boolean) => Promise<void>
  setResolved: (t: ReviewThread, resolved: boolean) => Promise<void>
}

/** The reply went through but the follow-up resolve didn't. */
export class PartialWrite extends Error {
  cause: unknown
  constructor(cause: unknown) { super("partial"); this.cause = cause }
}

const QUICK = ["Done", "Fixed, thanks!", "Good catch, will do", "Fixed in "]

function writeError(e: unknown) {
  const m = e instanceof Error ? e.message : String(e)
  if (e instanceof GhError && (e.status === 401 || e.status === 403)) return m
  if (/not accessible|insufficient|scope/i.test(m)) return "Your token can’t write to this repo. Classic tokens need the repo scope; fine-grained ones need Pull requests: Read and write."
  return m || "Something went wrong"
}

function ReplyBox({ t, actions, onClose }: { t: ReviewThread; actions: ThreadActions; onClose: () => void }) {
  const [body, setBody] = useState("")
  const [tab, setTab] = useState<"write" | "preview">("write")
  const [busy, setBusy] = useState<null | "reply" | "both">(null)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const canResolve = !t.isResolved && t.viewerCanResolve !== false
  const send = async (resolve: boolean) => {
    if (!body.trim() || busy) return
    setBusy(resolve ? "both" : "reply"); setError(null)
    try { await actions.reply(t, body.trim(), resolve); onClose() }
    catch (e) {
      if (e instanceof PartialWrite) { setBody(""); setError(`Reply posted, but resolving failed: ${writeError(e.cause)}`) }
      else setError(writeError(e))
      setBusy(null)
    }
  }
  const quick = (q: string) => {
    setBody((b) => (b.trim() ? b.replace(/\s*$/, " ") : "") + q)
    setTab("write")
    requestAnimationFrame(() => { const el = ref.current; if (el) { el.focus(); el.selectionStart = el.selectionEnd = el.value.length } })
  }
  return (
    <div className="mt-3 rounded-lg border bg-muted/30" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1 border-b px-2 py-1">
        {(["write", "preview"] as const).map((k) => (
          <Button key={k} size="xs" variant={tab === k ? "secondary" : "ghost"} onClick={() => setTab(k)} className="capitalize">{k}</Button>
        ))}
        <span className="ml-auto hidden text-[11px] text-muted-foreground sm:inline">Markdown · ⌘↵ reply{canResolve ? " · ⇧⌘↵ reply & resolve" : ""} · Esc cancel</span>
      </div>
      {tab === "write" ? (
        <textarea
          ref={ref}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); onClose() }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(e.shiftKey && canResolve) }
          }}
          disabled={!!busy}
          rows={3}
          placeholder="Reply to this thread…"
          aria-label="Reply"
          className="block min-h-20 w-full resize-y bg-transparent px-3 py-2 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      ) : (
        <div className="min-h-20 px-3 py-2">{body.trim() ? <Body body={body} before={[]} start={null} lang={null} /> : <p className="text-sm text-muted-foreground">Nothing to preview</p>}</div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 border-t px-2 py-2">
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => quick(q)} disabled={!!busy}
            className="rounded-full border bg-background px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">
            {q.trim()}{q.endsWith(" ") ? "…" : ""}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={onClose} disabled={!!busy}>Cancel</Button>
          <Button size="sm" variant={canResolve ? "outline" : "default"} onClick={() => send(false)} disabled={!body.trim() || !!busy}>
            {busy === "reply" ? <Loader2 className="animate-spin" /> : <Send />}Reply
          </Button>
          {canResolve && (
            <Button size="sm" onClick={() => send(true)} disabled={!body.trim() || !!busy}>
              {busy === "both" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Reply & resolve
            </Button>
          )}
        </div>
        {error && <p role="alert" className="w-full px-1 text-xs text-[color:var(--status-critical)]">{error}</p>}
      </div>
    </div>
  )
}

function ThreadFooter({ t, actions, replying, setReplying }: { t: ReviewThread; actions: ThreadActions; replying: boolean; setReplying: (v: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canToggle = t.isResolved ? t.viewerCanUnresolve !== false : t.viewerCanResolve !== false
  const toggle = async () => {
    setBusy(true); setError(null)
    try { await actions.setResolved(t, !t.isResolved) } catch (e) { setError(writeError(e)) }
    setBusy(false)
  }
  if (replying) return <ReplyBox t={t} actions={actions} onClose={() => setReplying(false)} />
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      {t.viewerCanReply !== false && (
        <Button size="sm" variant="outline" onClick={() => setReplying(true)}><Reply />Reply</Button>
      )}
      {canToggle && (
        <Button size="sm" variant={t.isResolved ? "outline" : "secondary"} onClick={toggle} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : t.isResolved ? <CircleDot /> : <CheckCircle2 />}
          {t.isResolved ? "Unresolve" : "Resolve"}
        </Button>
      )}
      {error && <p role="alert" className="w-full text-xs text-[color:var(--status-critical)]">{error}</p>}
    </div>
  )
}

function Thread({ t, kind, collapsed, onToggle, actions }: { t: ReviewThread; kind: Kind; collapsed: boolean; onToggle: () => void; actions: ThreadActions }) {
  const [replying, setReplying] = useState(false)
  const [open, setOpen] = useState(false)
  // show the replies once you've added one, so you see it land
  const count = useRef(t.comments.nodes.length)
  useEffect(() => { if (t.comments.nodes.length > count.current) setOpen(true); count.current = t.comments.nodes.length }, [t.comments.nodes.length])
  const [first, ...replies] = t.comments.nodes
  if (!first) return null
  const { start, end } = lineRange(t)
  const { context, target: before } = hunkSlice(t, first.diffHunk ?? "")
  const lang = langFromPath(t.path)
  const showContext = !hasSuggestion(first.body)
  return (
    <div
      tabIndex={0}
      data-thread={t.id}
      onKeyDown={(e) => {
        // C = reply, E = resolve / unresolve, when the thread itself has focus (click it or Tab to it)
        if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return
        if (e.key === "c" && t.viewerCanReply !== false) { e.preventDefault(); if (collapsed) onToggle(); setReplying(true) }
        if (e.key === "e") { e.preventDefault(); actions.setResolved(t, !t.isResolved).catch(() => {}) }
      }}
      className={cn("min-w-0 rounded-lg border bg-card p-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-3", kind === "blocking" && "border-l-4 border-l-[color:var(--status-critical)]", t.isResolved && "opacity-70")}>
      <div onClick={onToggle} className={cn("flex cursor-pointer flex-wrap items-center gap-2 text-xs select-none", !collapsed && "mb-2")}>
        <CollapseToggle collapsed={collapsed} onToggle={onToggle} label="comment" />
        <Person a={first.author} />
        <span className="text-sm font-medium">{first.author?.login ?? "ghost"}</span>
        <KindBadge kind={kind} />
        {t.isOutdated && <Badge variant="outline" className="border-dashed font-normal">Outdated</Badge>}
        {t.isResolved && <Badge variant="secondary" className="font-normal">Resolved</Badge>}
        <span className="text-muted-foreground">{start && end && start !== end ? `L${start}–${end}` : end ? `L${end}` : ""} · {ago(first.createdAt)}</span>
        {collapsed && replies.length > 0 && <span className="text-muted-foreground">· {replies.length} repl{replies.length === 1 ? "y" : "ies"}</span>}
        <Button variant="ghost" size="xs" asChild className="ml-auto">
          <a href={first.url} target="_blank" rel="noopener" aria-label="Open on GitHub" onClick={(e) => e.stopPropagation()}><span className="hidden sm:inline">GitHub</span><ExternalLink /></a>
        </Button>
      </div>
      {collapsed ? (
        <p onClick={onToggle} className="mt-1.5 cursor-pointer truncate pl-7 text-sm text-muted-foreground">{preview(first.body)}</p>
      ) : <>
      {showContext && <CodeContext context={context} target={before} end={end} lang={lang} />}
      <Body body={first.body} before={before} start={start} lang={lang} />
      {replies.length > 0 && (
        <div className="mt-2 border-t pt-2">
          <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            {replies.length} repl{replies.length === 1 ? "y" : "ies"}
            <span className="ml-1 inline-flex -space-x-1.5">{replies.slice(0, 4).map((r) => <Person key={r.id} a={r.author} size="size-4" />)}</span>
            {!open && <span className="ml-1">· last by {replies[replies.length - 1].author?.login} {ago(replies[replies.length - 1].createdAt)}</span>}
          </button>
          {open && (
            <div className="mt-2 space-y-3 pl-3">
              {replies.map((r) => (
                <div key={r.id} className="border-l-2 pl-3">
                  <div className="mb-1 flex items-center gap-2 text-xs">
                    <Person a={r.author} size="size-5" />
                    <span className="font-medium">{r.author?.login ?? "ghost"}</span>
                    <span className="text-muted-foreground">{ago(r.createdAt)}</span>
                  </div>
                  <Body body={r.body} before={before} start={start} lang={lang} />
                </div>
              ))}
              {t.comments.totalCount > t.comments.nodes.length && (
                <a href={first.url} target="_blank" rel="noopener" className="text-xs text-muted-foreground hover:underline">
                  + {t.comments.totalCount - t.comments.nodes.length} more on GitHub
                </a>
              )}
            </div>
          )}
        </div>
      )}
      <ThreadFooter t={t} actions={actions} replying={replying} setReplying={setReplying} />
      </>}
    </div>
  )
}

/* ---------- per-PR stats ---------- */
type Counts = Record<Kind | "all", number>
const zero = (): Counts => ({ all: 0, blocking: 0, suggestion: 0, question: 0, comment: 0, nit: 0 })
const latestOf = (pr: PullRequest) => Object.fromEntries(pr.reviewers.map((r) => [r.author.login, r.state])) as Record<string, ReviewState>

function standingReviews(pr: PullRequest, fb: PrFeedback): Review[] {
  const latest = latestOf(pr)
  const seen = new Set<string>()
  return [...fb.reviews].reverse().filter((r) => {
    const login = r.author?.login
    if (!login || seen.has(login) || r.state !== "CHANGES_REQUESTED" || latest[login] !== "CHANGES_REQUESTED" || !r.body.trim()) return false
    seen.add(login)
    return true
  })
}

interface Visible { showResolved: boolean; showOutdated: boolean }
function countsFor(pr: PullRequest, fb: PrFeedback | undefined, v: Visible): Counts {
  const c = zero()
  if (!fb) return c
  const latest = latestOf(pr)
  for (const t of fb.threads) {
    if ((!v.showResolved && t.isResolved) || (!v.showOutdated && t.isOutdated)) continue
    const k = classify(t, latest).kind
    c[k]++; c.all++
  }
  return c
}

/* ---------- PR list (left) ---------- */
function PrListItem({ pr, counts, standing, active, onClick }: { pr: PullRequest; counts: Counts; standing: boolean; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
        active ? "border-[color:var(--series-1)] bg-[color:var(--series-1)]/8" : "border-transparent hover:bg-muted/70",
      )}
    >
      <div className="line-clamp-2 text-sm font-medium">{pr.title}</div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{pr.repository.nameWithOwner} #{pr.number}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {(counts.blocking > 0 || standing) && (
          <Badge variant="outline" className="gap-1 border-[color:var(--status-critical)]/40 font-normal">
            <AlertOctagon className="size-3" style={{ color: "var(--status-critical)" }} />
            {counts.blocking > 0 ? `${counts.blocking} blocking` : "Changes requested"}
          </Badge>
        )}
        {counts.all > 0 && (
          <Badge variant="outline" className="gap-1 font-normal">
            <MessageSquareWarning className="size-3 text-muted-foreground" />{counts.all} thread{counts.all === 1 ? "" : "s"}
          </Badge>
        )}
        {counts.suggestion > 0 && (
          <Badge variant="outline" className="gap-1 font-normal">
            <Sparkles className="size-3" style={{ color: "var(--series-1)" }} />{counts.suggestion}
          </Badge>
        )}
        <span className="ml-auto inline-flex -space-x-1.5">
          {pr.reviewers.slice(0, 4).map((r) => <Person key={r.author.login} a={r.author} size="size-5" />)}
        </span>
      </div>
    </button>
  )
}

/* ---------- PR detail (right) ---------- */
function PrDetail({ pr, fb, filter, setFilter, vis, setVis, index, total, onPrev, onNext, onBack, actions, kept }: {
  pr: PullRequest; fb: PrFeedback; filter: Kind | "all"; setFilter: (k: Kind | "all") => void
  vis: Visible; setVis: (v: Visible) => void
  /** threads you resolved here stay visible (dimmed, with Unresolve) until the next refresh */
  actions: ThreadActions; kept: Set<string>
  index: number; total: number; onPrev: () => void; onNext: () => void; onBack: () => void
}) {
  const latest = useMemo(() => latestOf(pr), [pr])
  const counts = useMemo(() => countsFor(pr, fb, vis), [pr, fb, vis])
  const threads: Classified[] = useMemo(
    () => fb.threads
      .filter((t) => (vis.showResolved || !t.isResolved || kept.has(t.id)) && (vis.showOutdated || !t.isOutdated || kept.has(t.id)))
      .map((t) => ({ t, kind: classify(t, latest).kind }))
      .filter((c) => filter === "all" || c.kind === filter)
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)),
    [fb, latest, filter, vis, kept],
  )
  const summaries = filter === "all" || filter === "blocking" ? standingReviews(pr, fb) : []
  const byFile = new Map<string, Classified[]>()
  for (const c of threads) byFile.set(c.t.path, [...(byFile.get(c.t.path) ?? []), c])

  // Collapsed threads, review summaries ("r:" ids) and files ("f:" paths). Reset per PR.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  useEffect(() => setCollapsed(new Set()), [pr.id])
  const isCollapsed = (k: string) => collapsed.has(k)
  const toggle = (k: string) => setCollapsed((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const allKeys = [...summaries.map((r) => "r:" + r.id), ...threads.map((c) => c.t.id)]
  const anyOpen = allKeys.some((k) => !collapsed.has(k))
  const collapseAll = () => setCollapsed(new Set(allKeys))
  const expandAll = () => setCollapsed(new Set())

  return (
    <Card className="min-w-0">
      <CardHeader className="border-b">
        <div className="col-start-1 mb-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Button variant="ghost" size="xs" className="-ml-2 lg:hidden" onClick={onBack}><ChevronLeft />All PRs</Button>
          <span className="tabular-nums">PR {index + 1} of {total}</span>
          <span className="ml-auto inline-flex items-center gap-1">
            <Tooltip><TooltipTrigger asChild><Button variant="outline" size="icon-xs" onClick={onPrev} disabled={index === 0} aria-label="Previous PR"><ChevronLeft /></Button></TooltipTrigger><TooltipContent>Previous (K)</TooltipContent></Tooltip>
            <Tooltip><TooltipTrigger asChild><Button variant="outline" size="icon-xs" onClick={onNext} disabled={index === total - 1} aria-label="Next PR"><ChevronRight /></Button></TooltipTrigger><TooltipContent>Next (J)</TooltipContent></Tooltip>
          </span>
        </div>
        <CardTitle className="col-start-1 text-lg leading-snug">
          <a href={pr.url} target="_blank" rel="noopener" className="hover:underline">{pr.title}</a>
        </CardTitle>
        <CardDescription className="col-start-1 space-y-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <GitPullRequest className="size-3.5" />
            <span>{pr.repository.nameWithOwner} #{pr.number}</span>
            <span>· updated {ago(pr.updatedAt)}</span>
            <span className="tabular-nums">· <span className="text-[color:var(--status-good)]">+{pr.additions}</span> <span className="text-[color:var(--status-critical)]">−{pr.deletions}</span> in {pr.changedFiles} files</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pr.isDraft && <Badge variant="outline" className="border-dashed font-normal">Draft</Badge>}
            <CheckBadge state={pr.checks} />
            <ReviewBadge decision={pr.reviewDecision} />
            {pr.mergeable === "CONFLICTING" && (
              <Badge variant="outline" className="gap-1 font-normal"><AlertOctagon className="size-3" style={{ color: "var(--status-critical)" }} />Conflicts</Badge>
            )}
          </div>
          <div className="flex gap-2 sm:hidden">
            <Button variant="outline" size="sm" asChild className="flex-1"><a href={pr.url + "/files"} target="_blank" rel="noopener">Files <ExternalLink /></a></Button>
            <Button size="sm" asChild className="flex-1"><a href={pr.url} target="_blank" rel="noopener">Open PR <ExternalLink /></a></Button>
          </div>
          {pr.reviewers.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pr.reviewers.map((r) => {
                const s = STATE_LABEL[r.state]
                return (
                  <span key={r.author.login} className="inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-0.5 text-xs text-foreground">
                    <Person a={r.author} size="size-5" />
                    {r.author.login}
                    {s && <><s.icon className="size-3" style={{ color: s.color }} /><span className="text-muted-foreground">{s.label}</span></>}
                  </span>
                )
              })}
            </div>
          )}
        </CardDescription>
        <CardAction className="hidden gap-1.5 sm:flex">
          <Button variant="outline" size="sm" asChild><a href={pr.url + "/files"} target="_blank" rel="noopener">Files <ExternalLink /></a></Button>
          <Button size="sm" asChild><a href={pr.url} target="_blank" rel="noopener">Open PR <ExternalLink /></a></Button>
        </CardAction>
      </CardHeader>

      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-2 sm:px-4">
        {(["all", ...ORDER] as const).filter((k) => k === "all" || counts[k] > 0 || filter === k).map((k) => (
          <Button key={k} size="sm" variant={filter === k ? "secondary" : "ghost"} onClick={() => setFilter(k)} className="gap-1.5">
            {k !== "all" && (() => { const I = KIND[k].icon; return <I style={{ color: KIND[k].color }} /> })()}
            {k === "all" ? "All" : KIND[k].label}
            <span className="text-muted-foreground tabular-nums">{counts[k]}</span>
          </Button>
        ))}
        <div className="flex w-full items-center gap-4 px-2 pt-1 text-sm sm:ml-auto sm:w-auto sm:p-0">
          {allKeys.length > 0 && (
            <Button variant="ghost" size="xs" className="-ml-2 sm:ml-0" onClick={anyOpen ? collapseAll : expandAll}>
              {anyOpen ? <><ChevronsDownUp />Collapse all</> : <><ChevronsUpDown />Expand all</>}
            </Button>
          )}
          <div className="flex items-center gap-2">
            <Checkbox id="fo" checked={vis.showOutdated} onCheckedChange={(v) => setVis({ ...vis, showOutdated: v === true })} />
            <Label htmlFor="fo" className="font-normal">Outdated</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="fr" checked={vis.showResolved} onCheckedChange={(v) => setVis({ ...vis, showResolved: v === true })} />
            <Label htmlFor="fr" className="font-normal">Resolved</Label>
          </div>
        </div>
      </div>

      <CardContent className="space-y-5">
        {summaries.map((r) => (
          <div key={r.id} className="rounded-lg border border-l-4 border-l-[color:var(--status-critical)] p-3">
            <div onClick={() => toggle("r:" + r.id)} className={cn("flex cursor-pointer flex-wrap items-center gap-2 text-xs select-none", !isCollapsed("r:" + r.id) && "mb-2")}>
              <CollapseToggle collapsed={isCollapsed("r:" + r.id)} onToggle={() => toggle("r:" + r.id)} label="review" />
              <Person a={r.author} />
              <span className="text-sm font-medium">{r.author?.login}</span>
              <Badge variant="outline" className="gap-1 font-normal">
                <AlertOctagon className="size-3" style={{ color: "var(--status-critical)" }} />Requested changes
              </Badge>
              <span className="text-muted-foreground">{ago(r.submittedAt)}</span>
              <Button variant="ghost" size="xs" asChild className="ml-auto">
                <a href={r.url} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>Open <ExternalLink /></a>
              </Button>
            </div>
            {isCollapsed("r:" + r.id)
              ? <p onClick={() => toggle("r:" + r.id)} className="mt-1.5 cursor-pointer truncate pl-7 text-sm text-muted-foreground">{preview(r.body)}</p>
              : <Body body={r.body} before={[]} start={null} lang={null} />}
          </div>
        ))}
        {[...byFile.entries()].map(([path, list]) => (
          <div key={path} className="space-y-2">
            <button
              type="button"
              onClick={() => toggle("f:" + path)}
              aria-expanded={!isCollapsed("f:" + path)}
              className="flex w-full min-w-0 items-center gap-2 rounded-md py-0.5 text-left font-mono text-xs text-muted-foreground hover:text-foreground"
            >
              {isCollapsed("f:" + path) ? <ChevronRight className="size-3.5 shrink-0" /> : <ChevronDown className="size-3.5 shrink-0" />}
              <FileCode2 className="size-3.5 shrink-0" />
              <span className="truncate">{path}</span>
              <span className="shrink-0">· {list.length}</span>
            </button>
            {!isCollapsed("f:" + path) && list.map((c) => (
              <Thread key={c.t.id} t={c.t} kind={c.kind} collapsed={isCollapsed(c.t.id)} onToggle={() => toggle(c.t.id)} actions={actions} />
            ))}
          </div>
        ))}
        {!summaries.length && !threads.length && (
          <Empty>{filter === "all" ? "No open review threads on this PR" : `No ${KIND[filter].label.toLowerCase()} threads on this PR`}</Empty>
        )}
      </CardContent>
    </Card>
  )
}

interface Classified { t: ReviewThread; kind: Kind }

/* ---------- tab ---------- */
const keyOf = (p: PullRequest) => `${p.repository.nameWithOwner}/${p.number}`

export function FeedbackTab({ prs, token, loadedAt, selectedKey, onSelect }: {
  prs: PullRequest[]; token: string; loadedAt: Date; selectedKey: string | null
  /** key = owner/repo/number, null = the list; replace = don't add a history entry */
  onSelect: (key: string | null, replace?: boolean) => void
}) {
  const [data, setData] = useState<Record<string, PrFeedback> | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [filter, setFilter] = useState<Kind | "all">("all")
  const [vis, setVis] = useState<Visible>({ showResolved: false, showOutdated: true })
  const [kept, setKept] = useState<Set<string>>(() => new Set())

  const targets = useMemo(
    () => prs.filter((p) => p.unresolvedThreads > 0 || p.reviewers.some((r) => r.state === "CHANGES_REQUESTED") || vis.showResolved || keyOf(p) === selectedKey),
    [prs, vis.showResolved, selectedKey],
  )
  const ids = targets.map((p) => p.id).join(",")

  useEffect(() => {
    if (!ids) { setData({}); return }
    let live = true
    setError(null)
    fetchFeedback(token, ids.split(",")).then((d) => { if (live) { setData(d); setKept(new Set()) } }, (e) => live && setError(e))
    return () => { live = false }
  }, [ids, token, loadedAt])

  // apply a successful write locally instead of refetching everything
  const patch = (threadId: string, fn: (t: ReviewThread) => ReviewThread) => setData((d) => {
    if (!d) return d
    const out = { ...d }
    for (const [k, fb] of Object.entries(out))
      if (fb.threads.some((t) => t.id === threadId)) out[k] = { ...fb, threads: fb.threads.map((t) => (t.id === threadId ? fn(t) : t)) }
    return out
  })
  const setResolved = async (t: ReviewThread, resolved: boolean) => {
    const now = await setThreadResolved(token, t.id, resolved)
    setKept((k) => new Set(k).add(t.id))
    patch(t.id, (x) => ({ ...x, isResolved: now }))
  }
  const actions: ThreadActions = {
    setResolved,
    reply: async (t, body, resolve) => {
      const c: ThreadComment = await replyToThread(token, t.id, body)
      patch(t.id, (x) => ({ ...x, comments: { totalCount: x.comments.totalCount + 1, nodes: [...x.comments.nodes, c] } }))
      if (resolve) { try { await setResolved(t, true) } catch (e) { throw new PartialWrite(e) } }
    },
  }

  const stats = useMemo(() => {
    const m: Record<string, { counts: Counts; standing: boolean; score: number }> = {}
    for (const pr of targets) {
      const fb = data?.[pr.id]
      const counts = countsFor(pr, fb, vis)
      const standing = fb ? standingReviews(pr, fb).length > 0 || pr.reviewers.some((r) => r.state === "CHANGES_REQUESTED") : false
      m[pr.id] = { counts, standing, score: (counts.blocking + (standing ? 1 : 0)) * 1000 + counts.all }
    }
    return m
  }, [targets, data, vis])

  const ranked = useMemo(() => [...targets].sort((a, b) => (stats[b.id]?.score ?? 0) - (stats[a.id]?.score ?? 0)), [targets, stats])
  const total = useMemo(() => ranked.reduce((a, p) => a + (stats[p.id]?.counts.all ?? 0), 0), [ranked, stats])
  const blockingTotal = useMemo(() => ranked.reduce((a, p) => a + (stats[p.id]?.counts.blocking ?? 0), 0), [ranked, stats])

  const picked = ranked.find((p) => keyOf(p) === selectedKey)
  const current = picked ?? ranked[0]
  const mobileDetail = !!picked // on phones: list at #feedback, one PR at #feedback/owner/repo/n
  useEffect(() => { setFilter("all") }, [current?.id])
  const idx = current ? ranked.indexOf(current) : -1
  // clicking a PR adds a history step; prev/next and J/K just swap the PR in place
  const go = (i: number, replace = false) => { const p = ranked[i]; if (p) { onSelect(keyOf(p), replace); window.scrollTo({ top: 0, behavior: "smooth" }) } }
  const backToList = () => { if (history.state?.ghqv) history.back(); else onSelect(null, true) }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === "j") go(idx + 1, true)
      if (e.key === "k") go(idx - 1, true)
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  })

  if (error) return <SectionError error={error} />
  if (data && !ranked.length) return <Card><CardContent><Empty>No unresolved review feedback on your open PRs 🎉</Empty></CardContent></Card>

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
      <Card size="sm" className={cn("lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)]", mobileDetail && "hidden lg:flex")}>
        <CardHeader>
          <CardTitle>Your PRs with feedback</CardTitle>
          <CardDescription>
            {data ? <>{total} thread{total === 1 ? "" : "s"} on {ranked.length} PR{ranked.length === 1 ? "" : "s"}{blockingTotal ? <> · <span className="text-[color:var(--status-critical)]">{blockingTotal} blocking</span></> : null}</> : "Loading…"}
          </CardDescription>
        </CardHeader>
        <CardContent className="-mx-1 space-y-1 overflow-y-auto px-2">
          {!data
            ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)
            : ranked.map((pr) => (
              <PrListItem key={pr.id} pr={pr} counts={stats[pr.id].counts} standing={stats[pr.id].standing} active={pr.id === current?.id}
                onClick={() => go(ranked.indexOf(pr))} />
            ))}
        </CardContent>
      </Card>

      <div className={cn("min-w-0", !mobileDetail && "hidden lg:block")}>
        {!data || !current ? (
          <Card><CardContent className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Fetching review threads…</div>
            <Skeleton className="h-40 rounded-xl" /><Skeleton className="h-40 rounded-xl" />
          </CardContent></Card>
        ) : data[current.id] ? (
          <PrDetail pr={current} fb={data[current.id]} filter={filter} setFilter={setFilter} vis={vis} setVis={setVis}
            index={idx} total={ranked.length} onPrev={() => go(idx - 1, true)} onNext={() => go(idx + 1, true)} onBack={backToList} actions={actions} kept={kept} />
        ) : (
          <Card><CardContent><Empty>Couldn’t load feedback for this PR</Empty></CardContent></Card>
        )}
      </div>
    </div>
  )
}
