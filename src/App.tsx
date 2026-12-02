import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Bell, BookMarked, CircleDot, Eye, GitPullRequest, LayoutDashboard, LogOut, Moon, RefreshCw, Sun, Timer, Flame, MessageSquareWarning, ExternalLink, Activity as ActivityIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { TooltipProvider, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  clearToken, compact, fetchDashboard, GhError, getRate, loadToken, saveToken, type Dashboard, type Section,
} from "@/lib/github"
import { Login } from "@/components/dash/login"
import { Empty, IssueRow, PrRow, SectionError } from "@/components/dash/items"
import { Heatmap, LanguageBreakdown, MonthlyChart } from "@/components/dash/charts"
import { ReposTable } from "@/components/dash/repos"
import { EventList, NotificationList } from "@/components/dash/activity"
import { FeedbackTab } from "@/components/dash/feedback"

/* ---------- theme ---------- */
function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"))
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    try { localStorage.setItem("ghqv_theme", dark ? "dark" : "light") } catch { /* blocked */ }
  }, [dark])
  return [dark, setDark] as const
}

function loginError(e: unknown) {
  if (e instanceof GhError) {
    if (e.status === 401) return "GitHub rejected that token (401). Check you copied all of it and that it hasn’t expired."
    if (e.status === 403) return "GitHub refused the request (403). The token may be missing scopes, or you hit the rate limit."
    return `GitHub returned an error: ${e.message.slice(0, 140)}`
  }
  const msg = e instanceof Error ? e.message : String(e)
  if (/fetch|network|load failed/i.test(msg)) return "Couldn’t reach api.github.com. Check your connection, and open this file in Chrome or Safari rather than an in‑app preview."
  return msg
}

export default function App() {
  const [token, setToken] = useState<string | null>(loadToken)
  const [data, setData] = useState<Dashboard | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dark, setDark] = useTheme()
  const [auto, setAuto] = useState(() => { try { return localStorage.getItem("ghqv_auto") || "0" } catch { return "0" } })

  const load = useCallback(async (tok: string, remember?: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const d = await fetchDashboard(tok)
      if (remember !== undefined) saveToken(tok, remember)
      setToken(tok)
      setData(d)
    } catch (e) {
      setError(loginError(e))
      if (e instanceof GhError && e.status === 401) { clearToken(); setToken(null); setData(null) }
      else if (!data) setToken(null)
    } finally {
      setLoading(false)
    }
  }, [data])

  // first load with a saved token
  useEffect(() => { if (token && !data) load(token) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // auto refresh
  useEffect(() => {
    try { localStorage.setItem("ghqv_auto", auto) } catch { /* blocked */ }
    const mins = +auto
    if (!mins || !token) return
    const id = setInterval(() => load(token), mins * 60_000)
    return () => clearInterval(id)
  }, [auto, token, load])

  // "r" to refresh
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "r" && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement) && token && !loading) load(token)
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [token, loading, load])

  if (!token || (!data && !loading && error)) {
    return (
      <TooltipProvider>
        <Login busy={loading} error={error} onSubmit={(t, r) => load(t, r)} />
      </TooltipProvider>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-svh bg-muted/40">
        <Header
          data={data}
          loading={loading}
          dark={dark}
          onTheme={() => setDark(!dark)}
          onRefresh={() => load(token)}
          auto={auto}
          onAuto={setAuto}
          onSignOut={() => { clearToken(); setToken(null); setData(null); setError(null) }}
        />
        <main className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
          {error && data && <div className="mb-4"><SectionError error={new Error(error)} hint={error} /></div>}
          {data ? <Body data={data} token={token} setData={setData} /> : <LoadingSkeleton />}
        </main>
      </div>
    </TooltipProvider>
  )
}

/* ---------- header ---------- */
function Header(props: {
  data: Dashboard | null; loading: boolean; dark: boolean; onTheme: () => void; onRefresh: () => void
  auto: string; onAuto: (v: string) => void; onSignOut: () => void
}) {
  const { data, loading } = props
  const u = data?.user
  const rate = getRate()
  return (
    <header className="sticky top-0 z-30 mb-6 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        {u ? (
          <a href={u.html_url} target="_blank" rel="noopener" className="flex min-w-0 items-center gap-3">
            <Avatar className="size-9"><AvatarImage src={u.avatar_url} /><AvatarFallback>{u.login.slice(0, 2)}</AvatarFallback></Avatar>
            <div className="min-w-0 leading-tight">
              <div className="truncate font-semibold">{u.name || u.login}</div>
              <div className="truncate text-xs text-muted-foreground">@{u.login}{u.company ? ` · ${u.company}` : ""}</div>
            </div>
          </a>
        ) : (
          <div className="flex items-center gap-3"><Skeleton className="size-9 rounded-full" /><Skeleton className="h-4 w-32" /></div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {data && (
            <span className="hidden text-xs text-muted-foreground md:inline">
              Updated {data.loadedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              {rate && ` · API ${rate.remaining}/${rate.limit}`}
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" onClick={props.onRefresh} disabled={loading}>
                <RefreshCw className={loading ? "animate-spin" : ""} />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Refresh (R)</TooltipContent>
          </Tooltip>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon-sm" aria-label="Auto refresh">
                <Timer className={props.auto !== "0" ? "text-[color:var(--series-1)]" : ""} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel>Auto refresh</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={props.auto} onValueChange={props.onAuto}>
                <DropdownMenuRadioItem value="0">Off</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="2">Every 2 min</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="5">Every 5 min</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="15">Every 15 min</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="icon-sm" onClick={props.onTheme} aria-label="Toggle theme">
            {props.dark ? <Sun /> : <Moon />}
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={props.onSignOut} aria-label="Forget token"><LogOut /></Button>
            </TooltipTrigger>
            <TooltipContent>Forget token</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  )
}

/* ---------- body ---------- */
const count = <T,>(s: Section<T>, fn: (d: T) => number) => (s.ok ? fn(s.data) : null)

function Body({ data, token, setData }: { data: Dashboard; token: string; setData: (d: Dashboard) => void }) {
  const TABS = ["overview", "feedback", "prs", "issues", "inbox", "repos", "activity"]
  const [tab, setTabState] = useState(() => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview"))
  const [fbPr, setFbPr] = useState<string | null>(null)
  const openFeedback = (id: string) => { setFbPr(id); setTab("feedback"); window.scrollTo({ top: 0 }) }
  const setTab = (t: string) => { setTabState(t); history.replaceState(null, "", t === "overview" ? location.pathname + location.search : "#" + t) }
  const reviewN = count(data.reviewPrs, (d) => d.total)
  const myPrN = count(data.myPrs, (d) => d.total)
  const assignedN = count(data.assigned, (d) => d.total)
  const notifN = count(data.notifications, (d) => d.length)
  const repos = data.repos.ok ? data.repos.data : []
  const myPrs = data.myPrs.ok ? data.myPrs.data.items : []
  const unresolvedN = myPrs.reduce((a, p) => a + p.unresolvedThreads, 0)

  const needsAttention = useMemo(() => {
    if (!data.myPrs.ok) return []
    return data.myPrs.data.items.filter(
      (p) => !p.isDraft && (p.unresolvedThreads > 0 || p.checks === "FAILURE" || p.checks === "ERROR" || p.reviewDecision === "CHANGES_REQUESTED" || p.mergeable === "CONFLICTING"),
    )
  }, [data.myPrs])
  const readyToMerge = useMemo(
    () => (data.myPrs.ok ? data.myPrs.data.items.filter((p) => !p.isDraft && p.reviewDecision === "APPROVED" && p.checks !== "FAILURE" && p.mergeable !== "CONFLICTING") : []),
    [data.myPrs],
  )

  const onRead = (id: string) => {
    if (!data.notifications.ok) return
    setData({ ...data, notifications: { ok: true, data: data.notifications.data.filter((n) => n.id !== id) } })
  }
  const notifHint = (s: Section<unknown>) =>
    !s.ok && s.error instanceof GhError && (s.error.status === 403 || s.error.status === 404)
      ? "Notifications need a classic token with the “notifications” scope. Fine‑grained tokens can’t read them."
      : undefined


  const stats = [
    { label: "Review requests", value: reviewN, icon: Eye, tab: "prs", hot: !!reviewN, sub: "waiting on you" },
    { label: "Unresolved feedback", value: data.myPrs.ok ? unresolvedN : null, icon: MessageSquareWarning, tab: "feedback", hot: !!unresolvedN, sub: `threads on ${myPrs.filter((p) => p.unresolvedThreads).length} of your PRs` },
    { label: "Unread notifications", value: notifN === 50 ? "50+" : notifN, icon: Bell, tab: "inbox", hot: !!notifN, sub: "in your inbox" },
    { label: "My open PRs", value: myPrN, icon: GitPullRequest, tab: "prs", sub: readyToMerge.length ? `${readyToMerge.length} ready to merge` : needsAttention.length ? `${needsAttention.length} need attention` : "in flight" },
    { label: "Assigned issues", value: assignedN, icon: CircleDot, tab: "issues", sub: "open" },
    { label: "Contributions", value: data.contributions.ok ? compact(data.contributions.data.total) : null, icon: Flame, tab: "activity", sub: "last 12 months" },
  ]

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-6">
      <div className="overflow-x-auto">
        <TabsList>
          <TabsTrigger value="overview"><LayoutDashboard />Overview</TabsTrigger>
          <TabsTrigger value="feedback"><MessageSquareWarning />Review feedback {!!unresolvedN && <Badge className="ml-1 h-4 px-1.5 text-[10px]">{unresolvedN}</Badge>}</TabsTrigger>
          <TabsTrigger value="prs"><GitPullRequest />Pull requests {!!reviewN && <Badge className="ml-1 h-4 px-1.5 text-[10px]">{reviewN}</Badge>}</TabsTrigger>
          <TabsTrigger value="issues"><CircleDot />Issues</TabsTrigger>
          <TabsTrigger value="inbox"><Bell />Inbox {!!notifN && <Badge className="ml-1 h-4 px-1.5 text-[10px]">{notifN}</Badge>}</TabsTrigger>
          <TabsTrigger value="repos"><BookMarked />Repositories</TabsTrigger>
          <TabsTrigger value="activity"><ActivityIcon />Activity</TabsTrigger>
        </TabsList>
      </div>

      {/* ---------- OVERVIEW ---------- */}
      <TabsContent value="overview" className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {stats.map((s) => (
            <button key={s.label} onClick={() => setTab(s.tab)} className="text-left">
              <Card size="sm" className="h-full transition-colors hover:bg-accent/50">
                <CardHeader>
                  <CardDescription className="flex items-center justify-between">
                    {s.label}
                    <s.icon className="size-4" />
                  </CardDescription>
                  <div className={`text-3xl leading-tight font-semibold tabular-nums ${s.hot ? "text-[color:var(--series-1)]" : ""}`}>
                    {s.value ?? "–"}
                  </div>
                  <p className="text-xs text-muted-foreground">{s.sub}</p>
                </CardHeader>
              </Card>
            </button>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Waiting on your review</CardTitle>
              <CardDescription>Pull requests where you’re a requested reviewer</CardDescription>
              <CardAction><Button variant="ghost" size="sm" onClick={() => setTab("prs")}>View all</Button></CardAction>
            </CardHeader>
            <CardContent>
              {!data.reviewPrs.ok ? <SectionError error={data.reviewPrs.error} /> :
                data.reviewPrs.data.items.length ? <ul>{data.reviewPrs.data.items.slice(0, 5).map((p) => <PrRow key={p.id} pr={p} showAuthor />)}</ul> :
                <Empty>No reviews waiting on you 🎉</Empty>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Your PRs needing attention</CardTitle>
              <CardDescription>Unresolved review threads, failing CI, changes requested or conflicts</CardDescription>
              <CardAction><Button variant="ghost" size="sm" onClick={() => setTab("prs")}>View all</Button></CardAction>
            </CardHeader>
            <CardContent>
              {!data.myPrs.ok ? <SectionError error={data.myPrs.error} /> :
                needsAttention.length ? <ul>{needsAttention.slice(0, 5).map((p) => <PrRow key={p.id} pr={p} onOpenFeedback={openFeedback} />)}</ul> :
                <Empty>{readyToMerge.length ? `All clear — ${readyToMerge.length} PR${readyToMerge.length > 1 ? "s" : ""} ready to merge` : "All clear"}</Empty>}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Contributions</CardTitle>
            <CardDescription>{data.contributions.ok ? `${data.contributions.data.total.toLocaleString()} in the last 12 months` : "Last 12 months"}</CardDescription>
          </CardHeader>
          <CardContent>
            {!data.contributions.ok ? <SectionError error={data.contributions.error} /> : (
              <div className="grid gap-6 xl:grid-cols-[auto_1fr]">
                <Heatmap data={data.contributions.data} />
                <div className="grid grid-cols-2 content-start gap-3 sm:grid-cols-4 xl:grid-cols-2">
                  {([["Commits", data.contributions.data.commits], ["Pull requests", data.contributions.data.prs], ["Reviews", data.contributions.data.reviews], ["Issues", data.contributions.data.issues]] as const).map(([l, v]) => (
                    <div key={l} className="rounded-lg border p-3">
                      <div className="text-xs text-muted-foreground">{l}</div>
                      <div className="text-xl font-semibold tabular-nums">{v.toLocaleString()}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Unread notifications</CardTitle>
              <CardAction><Button variant="ghost" size="sm" onClick={() => setTab("inbox")}>Open inbox</Button></CardAction>
            </CardHeader>
            <CardContent>
              {!data.notifications.ok ? <SectionError error={data.notifications.error} hint={notifHint(data.notifications)} /> :
                <NotificationList items={data.notifications.data} token={token} onRead={onRead} limit={6} />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Languages</CardTitle><CardDescription>Share of your non‑fork repos</CardDescription></CardHeader>
            <CardContent>{data.repos.ok ? <LanguageBreakdown repos={repos} /> : <SectionError error={data.repos.error} />}</CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* ---------- FEEDBACK ---------- */}
      <TabsContent value="feedback">
        {data.myPrs.ok ? <FeedbackTab prs={myPrs} token={token} loadedAt={data.loadedAt} selectedId={fbPr} onSelect={setFbPr} /> : <SectionError error={data.myPrs.error} />}
      </TabsContent>

      {/* ---------- PULL REQUESTS ---------- */}
      <TabsContent value="prs" className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Review requests</CardTitle>
            <CardDescription>{reviewN ?? 0} open</CardDescription>
            <CardAction><ExtLink href={`https://github.com/pulls/review-requested`} /></CardAction>
          </CardHeader>
          <CardContent>
            {!data.reviewPrs.ok ? <SectionError error={data.reviewPrs.error} /> :
              data.reviewPrs.data.items.length ? <ul>{data.reviewPrs.data.items.map((p) => <PrRow key={p.id} pr={p} showAuthor />)}</ul> : <Empty>No reviews waiting on you 🎉</Empty>}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>My open pull requests</CardTitle>
              <CardDescription>{myPrN ?? 0} open · {readyToMerge.length} ready to merge</CardDescription>
              <CardAction><ExtLink href="https://github.com/pulls" /></CardAction>
            </CardHeader>
            <CardContent>
              {!data.myPrs.ok ? <SectionError error={data.myPrs.error} /> :
                data.myPrs.data.items.length ? <ul>{data.myPrs.data.items.map((p) => <PrRow key={p.id} pr={p} onOpenFeedback={openFeedback} />)}</ul> : <Empty>No open PRs</Empty>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Recently merged</CardTitle></CardHeader>
            <CardContent>
              {!data.mergedPrs.ok ? <SectionError error={data.mergedPrs.error} /> :
                data.mergedPrs.data.length ? <ul>{data.mergedPrs.data.map((p) => <PrRow key={p.id} pr={p} />)}</ul> : <Empty>Nothing merged yet</Empty>}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* ---------- ISSUES ---------- */}
      <TabsContent value="issues" className="grid gap-6 lg:grid-cols-2">
        {([["Assigned to me", data.assigned, "https://github.com/issues/assigned", true], ["Opened by me", data.created, "https://github.com/issues", false]] as const).map(([title, s, href, showAuthor]) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{s.ok ? `${s.data.total} open` : ""}</CardDescription>
              <CardAction><ExtLink href={href} /></CardAction>
            </CardHeader>
            <CardContent>
              {!s.ok ? <SectionError error={s.error} /> :
                s.data.items.length ? <ul>{s.data.items.map((i) => <IssueRow key={i.id} issue={i} showAuthor={showAuthor} />)}</ul> : <Empty>Nothing here</Empty>}
            </CardContent>
          </Card>
        ))}
      </TabsContent>

      {/* ---------- INBOX ---------- */}
      <TabsContent value="inbox">
        <Card>
          <CardHeader>
            <CardTitle>Unread notifications</CardTitle>
            <CardDescription>Hover a row and press ✓ to mark it read on GitHub</CardDescription>
            <CardAction><ExtLink href="https://github.com/notifications" /></CardAction>
          </CardHeader>
          <CardContent>
            {!data.notifications.ok ? <SectionError error={data.notifications.error} hint={notifHint(data.notifications)} /> :
              <NotificationList items={data.notifications.data} token={token} onRead={onRead} />}
          </CardContent>
        </Card>
      </TabsContent>

      {/* ---------- REPOS ---------- */}
      <TabsContent value="repos">
        <Card>
          <CardHeader>
            <CardTitle>Repositories</CardTitle>
            <CardDescription>Yours, plus ones you collaborate on or reach through an organization</CardDescription>
          </CardHeader>
          <CardContent>{data.repos.ok ? <ReposTable repos={repos} me={data.user.login} /> : <SectionError error={data.repos.error} />}</CardContent>
        </Card>
      </TabsContent>

      {/* ---------- ACTIVITY ---------- */}
      <TabsContent value="activity" className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Contributions per month</CardTitle><CardDescription>Last 12 months</CardDescription></CardHeader>
            <CardContent>{data.contributions.ok ? <MonthlyChart data={data.contributions.data} /> : <SectionError error={data.contributions.error} />}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Contribution calendar</CardTitle></CardHeader>
            <CardContent>{data.contributions.ok ? <Heatmap data={data.contributions.data} /> : <SectionError error={data.contributions.error} />}</CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Recent activity</CardTitle><CardDescription>Your latest public events</CardDescription></CardHeader>
          <CardContent>{data.events.ok ? <EventList events={data.events.data} /> : <SectionError error={data.events.error} />}</CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  )
}

function ExtLink({ href }: { href: string }) {
  return (
    <Button variant="ghost" size="sm" asChild>
      <a href={href} target="_blank" rel="noopener">GitHub <ExternalLink /></a>
    </Button>
  )
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-[520px] max-w-full" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Separator />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  )
}
