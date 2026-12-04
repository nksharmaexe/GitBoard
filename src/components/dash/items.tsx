import { AlertCircle, CalendarDays, CheckCircle2, CircleDashed, CircleDot, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, MessageSquare, XCircle, Clock, GitMerge, Inbox, MessageSquareWarning, EyeOff, Eye } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { HIDE_LABEL, type HideMode } from "@/lib/hidden"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ago, GhError, type CheckState, type Issue, type Label, type PullRequest } from "@/lib/github"

export function CheckBadge({ state }: { state: CheckState }) {
  if (!state) return null
  const map = {
    SUCCESS: { icon: CheckCircle2, label: "Checks passing", color: "var(--status-good)" },
    FAILURE: { icon: XCircle, label: "Checks failing", color: "var(--status-critical)" },
    ERROR: { icon: XCircle, label: "Checks errored", color: "var(--status-critical)" },
    PENDING: { icon: Clock, label: "Checks running", color: "var(--status-warning)" },
    EXPECTED: { icon: Clock, label: "Checks expected", color: "var(--status-warning)" },
  } as const
  const m = map[state]
  const Icon = m.icon
  return (
    <Badge variant="outline" className="gap-1 font-normal">
      <Icon className="size-3" style={{ color: m.color }} />
      {m.label.replace("Checks ", "CI ")}
    </Badge>
  )
}

export function ReviewBadge({ decision }: { decision: PullRequest["reviewDecision"] }) {
  if (!decision) return null
  if (decision === "APPROVED")
    return <Badge variant="outline" className="gap-1 font-normal"><CheckCircle2 className="size-3" style={{ color: "var(--status-good)" }} />Approved</Badge>
  if (decision === "CHANGES_REQUESTED")
    return <Badge variant="outline" className="gap-1 font-normal"><AlertCircle className="size-3" style={{ color: "var(--status-critical)" }} />Changes requested</Badge>
  return <Badge variant="outline" className="gap-1 font-normal"><CircleDashed className="size-3 text-muted-foreground" />Review required</Badge>
}

export function LabelChip({ label }: { label: Label }) {
  return (
    <Badge variant="secondary" className="gap-1 font-normal">
      <span className="size-2 rounded-full" style={{ background: `#${label.color}` }} />
      {label.name}
    </Badge>
  )
}

function Who({ author }: { author: { login: string; avatarUrl: string } | null }) {
  if (!author) return null
  return (
    <Avatar className="size-5">
      <AvatarImage src={author.avatarUrl} alt={author.login} />
      <AvatarFallback className="text-[10px]">{author.login.slice(0, 2)}</AvatarFallback>
    </Avatar>
  )
}

/** "12 Nov" this year, "12 Nov 2025" before that. */
export function shortDate(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })
}
const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })

export type PrStateKind = "open" | "draft" | "merged" | "closed"
export function prState(pr: PullRequest): PrStateKind {
  if (pr.state === "MERGED" || pr.mergedAt) return "merged"
  if (pr.state === "CLOSED") return "closed"
  return pr.isDraft ? "draft" : "open"
}
export const PR_STATE: Record<PrStateKind, { icon: React.ElementType; color: string; label: string }> = {
  open: { icon: GitPullRequest, color: "var(--pr-open)", label: "Open" },
  draft: { icon: GitPullRequestDraft, color: "var(--muted-foreground)", label: "Draft" },
  merged: { icon: GitMerge, color: "var(--pr-merged)", label: "Merged" },
  closed: { icon: GitPullRequestClosed, color: "var(--pr-closed)", label: "Closed" },
}

export function PrRow({ pr, showAuthor = false, onOpenFeedback, onOpenConflicts, onHide, hiddenMode, onUnhide }: {
  pr: PullRequest; showAuthor?: boolean; onOpenFeedback?: (id: string) => void; onOpenConflicts?: (pr: PullRequest) => void
  /** "Hide" menu (needs-attention list only); hiddenMode set = this row is shown while hidden */
  onHide?: (pr: PullRequest, mode: HideMode) => void; hiddenMode?: HideMode | null; onUnhide?: (pr: PullRequest) => void
}) {
  const st = prState(pr)
  const { icon: Icon, color, label } = PR_STATE[st]
  return (
    <li className={`group flex gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60 ${hiddenMode ? "opacity-60" : ""}`}>
      <Icon className="mt-0.5 size-4 shrink-0" style={{ color }} aria-label={label} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <a href={pr.url} target="_blank" rel="noopener" className="block truncate font-medium hover:underline" title={pr.title}>
          {pr.title}
        </a>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {showAuthor && <Who author={pr.author} />}
          <span>{pr.repository.nameWithOwner} #{pr.number}</span>
          <span>·</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex items-center gap-1"><CalendarDays className="size-3" />opened {shortDate(pr.createdAt)}</span>
            </TooltipTrigger>
            <TooltipContent>Opened {fullDate(pr.createdAt)}</TooltipContent>
          </Tooltip>
          <span>·</span>
          <span>{st === "merged" ? `merged ${ago(pr.mergedAt)}` : st === "closed" ? `closed ${ago(pr.closedAt)}` : `updated ${ago(pr.updatedAt)}`}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="tabular-nums">
                <span className="text-[color:var(--status-good)]">+{pr.additions}</span>{" "}
                <span className="text-[color:var(--status-critical)]">−{pr.deletions}</span>
              </span>
            </TooltipTrigger>
            <TooltipContent>{pr.changedFiles} files changed</TooltipContent>
          </Tooltip>
          {pr.comments.totalCount > 0 && (
            <span className="inline-flex items-center gap-1"><MessageSquare className="size-3" />{pr.comments.totalCount}</span>
          )}
        </div>
        {st === "closed" && <div className="flex flex-wrap gap-1.5"><Badge variant="outline" className="gap-1 font-normal"><GitPullRequestClosed className="size-3" style={{ color }} />Closed without merging</Badge>{pr.labels.map((l) => <LabelChip key={l.name} label={l} />)}</div>}
        {(st === "open" || st === "draft") && (
          <div className="flex flex-wrap gap-1.5">
            {pr.isDraft && <Badge variant="outline" className="border-dashed font-normal">Draft</Badge>}
            <CheckBadge state={pr.checks} />
            <ReviewBadge decision={pr.reviewDecision} />
            {pr.unresolvedThreads > 0 && (
              onOpenFeedback ? (
                <button onClick={() => onOpenFeedback(pr.id)} className="rounded-4xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  <Badge variant="outline" className="cursor-pointer gap-1 font-normal hover:bg-muted"><MessageSquareWarning className="size-3" style={{ color: "var(--status-warning)" }} />{pr.unresolvedThreads} unresolved · view</Badge>
                </button>
              ) : (
                <Badge variant="outline" className="gap-1 font-normal"><MessageSquareWarning className="size-3" style={{ color: "var(--status-warning)" }} />{pr.unresolvedThreads} unresolved</Badge>
              )
            )}
            {pr.mergeable === "CONFLICTING" && (
              onOpenConflicts ? (
                <button onClick={() => onOpenConflicts(pr)} className="rounded-4xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  <Badge variant="outline" className="cursor-pointer gap-1 font-normal hover:bg-muted"><AlertCircle className="size-3" style={{ color: "var(--status-critical)" }} />Conflicts · view</Badge>
                </button>
              ) : (
                <Badge variant="outline" className="gap-1 font-normal"><AlertCircle className="size-3" style={{ color: "var(--status-critical)" }} />Conflicts</Badge>
              )
            )}
            {pr.labels.map((l) => <LabelChip key={l.name} label={l} />)}
            {hiddenMode && <Badge variant="secondary" className="gap-1 font-normal"><EyeOff className="size-3" />Hidden · {HIDE_LABEL[hiddenMode].toLowerCase()}</Badge>}
          </div>
        )}
      </div>
      {hiddenMode && onUnhide ? (
        <Button variant="ghost" size="xs" className="shrink-0 self-start" onClick={() => onUnhide(pr)}><Eye />Unhide</Button>
      ) : onHide && (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" aria-label="Hide this PR"
                  className="shrink-0 self-start text-muted-foreground md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:data-[state=open]:opacity-100">
                  <EyeOff />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Hide this PR</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Hide from your lists</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {(Object.keys(HIDE_LABEL) as HideMode[]).map((m) => (
              <DropdownMenuItem key={m} onSelect={() => onHide(pr, m)}>{HIDE_LABEL[m]}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  )
}

export function IssueRow({ issue, showAuthor = false }: { issue: Issue; showAuthor?: boolean }) {
  return (
    <li className="flex gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60">
      <CircleDot className="mt-0.5 size-4 shrink-0" style={{ color: "var(--status-good)" }} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <a href={issue.url} target="_blank" rel="noopener" className="block truncate font-medium hover:underline" title={issue.title}>
          {issue.title}
        </a>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {showAuthor && <Who author={issue.author} />}
          <span>{issue.repository.nameWithOwner} #{issue.number}</span>
          <span>·</span>
          <span>updated {ago(issue.updatedAt)}</span>
          {issue.comments.totalCount > 0 && (
            <span className="inline-flex items-center gap-1"><MessageSquare className="size-3" />{issue.comments.totalCount}</span>
          )}
        </div>
        {issue.labels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">{issue.labels.map((l) => <LabelChip key={l.name} label={l} />)}</div>
        )}
      </div>
    </li>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
      <Inbox className="size-6 opacity-60" />
      {children}
    </div>
  )
}

export function SectionError({ error, hint }: { error: Error; hint?: string }) {
  const status = error instanceof GhError ? error.status : undefined
  return (
    <Alert variant="destructive" className="my-2">
      <AlertCircle />
      <AlertTitle>Couldn’t load this{status ? ` (${status})` : ""}</AlertTitle>
      <AlertDescription>{hint ?? error.message.slice(0, 160)}</AlertDescription>
    </Alert>
  )
}
