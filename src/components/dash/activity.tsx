import { useState } from "react"
import { Check, GitBranch, GitCommitHorizontal, GitFork, GitPullRequest, MessageSquare, CircleDot, Star, Tag, Eye, Trash2, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ago, markNotificationRead, notificationUrl, type GhEvent, type Notification } from "@/lib/github"
import { Empty } from "./items"

export function NotificationList({ items, token, onRead, limit }: { items: Notification[]; token: string; onRead: (id: string) => void; limit?: number }) {
  const [busy, setBusy] = useState<string | null>(null)
  const list = limit ? items.slice(0, limit) : items
  if (!items.length) return <Empty>Inbox zero ✨</Empty>
  return (
    <ul className="space-y-0.5">
      {list.map((n) => (
        <li key={n.id} className="group flex items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60">
          <Avatar className="mt-0.5 size-6 rounded-md">
            <AvatarImage src={n.repository.owner.avatar_url} />
            <AvatarFallback className="rounded-md text-[10px]">{n.repository.full_name.slice(0, 2)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 space-y-1">
            <a href={notificationUrl(n)} target="_blank" rel="noopener" className="block truncate font-medium hover:underline">{n.subject.title}</a>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <Badge variant="secondary" className="font-normal">{n.subject.type.replace(/([a-z])([A-Z])/g, "$1 $2")}</Badge>
              <Badge variant="outline" className="font-normal">{n.reason.replace(/_/g, " ")}</Badge>
              <span>{n.repository.full_name}</span>
              <span>· {ago(n.updated_at)}</span>
            </div>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                disabled={busy === n.id}
                onClick={async () => {
                  setBusy(n.id)
                  try { await markNotificationRead(token, n.id); onRead(n.id) } finally { setBusy(null) }
                }}
                aria-label="Mark as read"
              >
                <Check />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Mark as read</TooltipContent>
          </Tooltip>
        </li>
      ))}
    </ul>
  )
}

function describe(e: GhEvent): { icon: React.ElementType; text: React.ReactNode; url?: string } {
  const p = e.payload
  const repo = <span className="font-medium text-foreground">{e.repo.name}</span>
  switch (e.type) {
    case "PushEvent": {
      const n = p.size ?? p.commits?.length ?? p.distinct_size
      const branch = p.ref?.replace("refs/heads/", "")
      return { icon: GitCommitHorizontal, text: <>Pushed {n ? `${n} commit${n === 1 ? "" : "s"}` : "commits"} to {repo}{branch && <> on <code className="rounded bg-muted px-1 text-xs">{branch}</code></>}</> }
    }
    case "PullRequestEvent":
      return { icon: GitPullRequest, url: p.pull_request?.html_url, text: <>{p.pull_request?.merged ? "Merged" : cap(p.action)} PR #{p.number ?? p.pull_request?.number} in {repo}{p.pull_request?.title && <span className="text-muted-foreground"> — {p.pull_request.title}</span>}</> }
    case "IssuesEvent":
      return { icon: CircleDot, url: p.issue?.html_url, text: <>{cap(p.action)} issue #{p.issue?.number} in {repo}{p.issue?.title && <span className="text-muted-foreground"> — {p.issue.title}</span>}</> }
    case "IssueCommentEvent":
      return { icon: MessageSquare, url: p.comment?.html_url, text: <>Commented on #{p.issue?.number} in {repo}{p.issue?.title && <span className="text-muted-foreground"> — {p.issue.title}</span>}</> }
    case "PullRequestReviewEvent":
      return { icon: Eye, url: p.review?.html_url ?? p.pull_request?.html_url, text: <>Reviewed #{p.pull_request?.number} in {repo}</> }
    case "PullRequestReviewCommentEvent":
      return { icon: MessageSquare, url: p.comment?.html_url, text: <>Review comment on #{p.pull_request?.number} in {repo}</> }
    case "CreateEvent":
      return { icon: p.ref_type === "tag" ? Tag : GitBranch, text: <>Created {p.ref_type} {p.ref && <code className="rounded bg-muted px-1 text-xs">{p.ref}</code>} in {repo}</> }
    case "DeleteEvent":
      return { icon: Trash2, text: <>Deleted {p.ref_type} <code className="rounded bg-muted px-1 text-xs">{p.ref}</code> in {repo}</> }
    case "WatchEvent": return { icon: Star, text: <>Starred {repo}</> }
    case "ForkEvent": return { icon: GitFork, url: p.forkee?.html_url, text: <>Forked {repo}</> }
    case "ReleaseEvent": return { icon: Tag, url: p.release?.html_url, text: <>Released {p.release?.tag_name} in {repo}</> }
    default: return { icon: Activity, text: <>{e.type.replace("Event", "")} in {repo}</> }
  }
}
const cap = (s?: string) => (s ? s[0].toUpperCase() + s.slice(1) : "")

export function EventList({ events, limit }: { events: GhEvent[]; limit?: number }) {
  if (!events.length) return <Empty>No recent public activity</Empty>
  const list = limit ? events.slice(0, limit) : events
  return (
    <ol className="relative ml-3 border-l">
      {list.map((e) => {
        const d = describe(e)
        const Icon = d.icon
        const body = <span className="text-sm text-muted-foreground">{d.text}</span>
        return (
          <li key={e.id} className="relative pb-4 pl-6 last:pb-0">
            <span className="absolute top-0.5 -left-3 flex size-6 items-center justify-center rounded-full border bg-background">
              <Icon className="size-3.5 text-muted-foreground" />
            </span>
            <div className="min-w-0">
              {d.url ? <a href={d.url} target="_blank" rel="noopener" className="hover:underline">{body}</a> : body}
              <div className="text-xs text-muted-foreground/80">{ago(e.created_at)}</div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
