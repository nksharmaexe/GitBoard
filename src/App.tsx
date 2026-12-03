import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Bell, BookMarked, Check, Download, ShieldCheck, CircleDot, Eye, EyeOff, GitMerge, Lock, GitPullRequest, LayoutDashboard, LogOut, Menu, Moon, RefreshCw, Sun, Timer, Flame, MessageSquareWarning, ExternalLink, Activity as ActivityIcon,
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
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  clearToken, compact, fetchDashboard, GhError, getRate, loadToken, parsePrKey, saveToken, type Contributions, type Dashboard, type PullRequest, type Section,
} from "@/lib/github"
import { Login } from "@/components/dash/login"
import { Empty, IssueRow, PrRow, SectionError } from "@/components/dash/items"
import { Heatmap, LanguageBreakdown, MonthlyChart } from "@/components/dash/charts"
import { ReposTable } from "@/components/dash/repos"
import { EventList, NotificationList } from "@/components/dash/activity"
import { FeedbackTab } from "@/components/dash/feedback"
import { ConflictsView } from "@/components/dash/conflicts"
import { useInstall } from "@/lib/install"
import { Logo } from "@/components/logo"
import { PrivacyPage } from "@/components/dash/privacy"
import { useHidden } from "@/lib/hidden"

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

/* ---------- navigation ---------- */
interface NavItem { id: string; label: string; icon: React.ElementType; count?: number | null }
const TAB_IDS = ["overview", "feedback", "prs", "issues", "inbox", "repos", "activity", "conflicts", "privacy"]

/* ---------- routing (hash based, real browser history) ---------- */
// #prs, #inbox … plus #feedback/<owner>/<repo>/<number> and #conflicts/<owner>/<repo>/<number> for one PR
interface Route { tab: string; pr: string | null }
function parseHash(): Route {
  let hash = location.hash.slice(1)
  try { hash = decodeURIComponent(hash) } catch { /* malformed %-escape: use as is */ }
  const [t, ...rest] = hash.split("/")
  let tab = TAB_IDS.includes(t) ? t : "overview"
  // only well-formed owner/repo/number keys; anything else falls back to the tab's list
  const pr = (tab === "feedback" || tab === "conflicts") && parsePrKey(rest.join("/")) ? rest.join("/") : null
  if (tab === "conflicts" && !pr) tab = "prs"
  return { tab, pr }
}
const hrefFor = (r: Route) => (r.tab === "overview" ? location.pathname + location.search : `#${r.tab}${r.pr ? "/" + r.pr : ""}`)
export const prKey = (p: { repository: { nameWithOwner: string }; number: number }) => `${p.repository.nameWithOwner}/${p.number}`

function useRoute() {
  const [route, setRoute] = useState<Route>(parseHash)
  useEffect(() => {
    const onPop = () => { setRoute(parseHash()); window.scrollTo({ top: 0 }) }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])
  const navigate = useCallback((r: Route, opts: { replace?: boolean } = {}) => {
    const cur = parseHash()
    if (cur.tab === r.tab && cur.pr === r.pr) return
    const fn = opts.replace ? history.replaceState : history.pushState
    fn.call(history, { ghqv: true }, "", hrefFor(r))
    setRoute(r)
    if (!opts.replace) window.scrollTo({ top: 0 })
  }, [])
  return [route, navigate] as const
}

function buildNav(data: Dashboard | null): NavItem[] {
  const n = <T,>(s: Section<T> | undefined, fn: (d: T) => number) => (s && s.ok ? fn(s.data) : null)
  return [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "feedback", label: "Review feedback", icon: MessageSquareWarning, count: n(data?.myPrs, (d) => d.items.reduce((a, p) => a + p.unresolvedThreads, 0)) },
    { id: "prs", label: "Pull requests", icon: GitPullRequest, count: n(data?.reviewPrs, (d) => d.total) },
    { id: "issues", label: "Issues", icon: CircleDot },
    { id: "inbox", label: "Inbox", icon: Bell, count: n(data?.notifications, (d) => d.length) },
    { id: "repos", label: "Repositories", icon: BookMarked },
    { id: "activity", label: "Activity", icon: ActivityIcon },
  ]
}

export default function App() {
  const [route, navigate] = useRoute()
  const tab = route.tab
  const setTab = (t: string) => navigate({ tab: t, pr: null })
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
      if (e.key === "r" && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement) && token && !loading) load(token)
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [token, loading, load])

  if (tab === "privacy") {
    return (
      <PrivacyPage
        onBack={() => (history.state?.ghqv ? history.back() : navigate({ tab: "overview", pr: null }, { replace: true }))}
        onCleared={() => { setToken(null); setData(null); setError(null) }}
      />
    )
  }

  if (!token || (!data && !loading && error)) {
    return (
      <TooltipProvider>
        <Login busy={loading} error={error} onSubmit={(t, r) => load(t, r)} onPrivacy={() => setTab("privacy")} />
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
          nav={buildNav(data)}
          tab={tab}
          onTab={setTab}
          onSignOut={() => { clearToken(); setToken(null); setData(null); setError(null) }}
        />
        <main className="mx-auto max-w-7xl px-3 pb-16 sm:px-6">
          {error && data && <div className="mb-4"><SectionError error={new Error(error)} hint={error} /></div>}
          {data ? <Body data={data} token={token} setData={setData} tab={tab} setTab={setTab} fbPr={route.pr} navigate={navigate} nav={buildNav(data)} /> : <LoadingSkeleton />}
        </main>
        <footer className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-8 text-xs text-muted-foreground sm:px-6">
          <ShieldCheck className="size-3.5" />
          Runs in your browser. Your token is only sent to api.github.com.
          <button onClick={() => setTab("privacy")} className="underline underline-offset-2 hover:text-foreground">Privacy</button>
        </footer>
      </div>
    </TooltipProvider>
  )
}

/* ---------- header ---------- */
function Header(props: {
  data: Dashboard | null; loading: boolean; dark: boolean; onTheme: () => void; onRefresh: () => void
  auto: string; onAuto: (v: string) => void; onSignOut: () => void
  nav: NavItem[]; tab: string; onTab: (t: string) => void
}) {
  const { data, loading } = props
  const u = data?.user
  const rate = getRate()
  return (
    <header className="sticky top-0 z-30 mb-4 border-b bg-background/80 backdrop-blur md:mb-6">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-3 sm:px-6 md:h-16">
        <button type="button" onClick={() => props.onTab("overview")} className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" aria-label="GitBoard home">
          <Logo className="size-8" />
          <span className="text-lg font-semibold tracking-tight">GitBoard</span>
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          {data && (
            <span className="hidden text-xs text-muted-foreground md:inline">
              Updated {data.loadedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              {rate && ` · API ${rate.remaining}/${rate.limit}`}
            </span>
          )}
          <div className="hidden items-center gap-1.5 md:flex">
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
          </div>
          <InstallButton />
          <Button variant="ghost" size="icon" className="md:size-8 md:border md:border-border" onClick={props.onTheme} aria-label="Toggle theme">
            {props.dark ? <Sun /> : <Moon />}
          </Button>
          <ProfileMenu user={u} onSignOut={props.onSignOut} onPrivacy={() => props.onTab("privacy")} />
          <MobileMenu {...props} />
        </div>
      </div>
    </header>
  )
}

/* ---------- profile (desktop, right side of the header) ---------- */
function ProfileMenu({ user: u, onSignOut, onPrivacy }: { user: Dashboard["user"] | undefined; onSignOut: () => void; onPrivacy: () => void }) {
  if (!u) return <div className="hidden items-center gap-2 pl-1 md:flex"><Skeleton className="size-8 rounded-full" /><Skeleton className="hidden h-4 w-24 lg:block" /></div>
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="ml-1 hidden items-center gap-2.5 rounded-full py-1 pr-1 pl-1 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:flex lg:rounded-lg lg:pr-2.5" aria-label="Account menu">
          <Avatar className="size-8"><AvatarImage src={u.avatar_url} /><AvatarFallback>{u.login.slice(0, 2)}</AvatarFallback></Avatar>
          <span className="hidden max-w-40 min-w-0 leading-tight lg:block">
            <span className="block truncate text-sm font-semibold">{u.name || u.login}</span>
            <span className="block truncate text-xs text-muted-foreground">@{u.login}</span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-0">
        <div className="flex items-center gap-3 border-b px-3 py-3">
          <Avatar className="size-9"><AvatarImage src={u.avatar_url} /><AvatarFallback>{u.login.slice(0, 2)}</AvatarFallback></Avatar>
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold">{u.name || u.login}</div>
            <div className="truncate text-xs text-muted-foreground">@{u.login}{u.company ? ` · ${u.company}` : ""}</div>
          </div>
        </div>
        <div className="p-1">
          <DropdownMenuItem asChild><a href={u.html_url} target="_blank" rel="noopener"><ExternalLink />Your GitHub profile</a></DropdownMenuItem>
          <DropdownMenuItem onSelect={onPrivacy}><ShieldCheck />Privacy</DropdownMenuItem>
        </div>
        <DropdownMenuSeparator className="m-0" />
        <div className="p-1">
          <DropdownMenuItem onSelect={onSignOut}><LogOut />Sign out</DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* ---------- install as app ---------- */
function InstallButton() {
  const { canInstall, install } = useInstall()
  if (!canInstall) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="sm" className="hidden md:inline-flex" onClick={install}><Download />Install</Button>
      </TooltipTrigger>
      <TooltipContent>Install as an app with its own window</TooltipContent>
    </Tooltip>
  )
}

/* ---------- mobile menu ---------- */
function MobileMenu(props: {
  data: Dashboard | null; loading: boolean; onRefresh: () => void; auto: string; onAuto: (v: string) => void
  onSignOut: () => void; nav: NavItem[]; tab: string; onTab: (t: string) => void
}) {
  const u = props.data?.user
  const rate = getRate()
  const { canInstall, install } = useInstall()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu"><Menu className="size-5" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[min(15rem,calc(100vw-1.5rem))] max-h-[calc(100svh-5rem)] overflow-y-auto p-0">
        {u && (
          <div className="flex items-center gap-2.5 border-b px-3 py-2.5">
            <Avatar className="size-8"><AvatarImage src={u.avatar_url} /><AvatarFallback>{u.login.slice(0, 2)}</AvatarFallback></Avatar>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold">{u.name || u.login}</div>
              <div className="truncate text-xs text-muted-foreground">@{u.login}{u.company ? ` · ${u.company}` : ""}</div>
            </div>
          </div>
        )}
        <div className="p-1">
          {props.nav.map((n) => (
            <DropdownMenuItem key={n.id} onSelect={() => props.onTab(n.id)} className="gap-2.5 px-2.5 py-1.5 text-sm">
              <n.icon className="size-4 text-muted-foreground" />
              <span>{n.label}</span>
              {!!n.count && <Badge className="h-4.5 px-1.5 text-[10px]">{n.count}</Badge>}
              {props.tab === n.id && <Check className="ml-auto size-4" style={{ color: "var(--status-good)" }} />}
            </DropdownMenuItem>
          ))}
        </div>
        <DropdownMenuSeparator className="m-0" />
        <div className="p-1">
          <DropdownMenuItem onSelect={(e) => { e.preventDefault(); props.onRefresh() }} disabled={props.loading} className="gap-2.5 px-2.5 py-1.5 text-sm">
            <RefreshCw className={`size-4 text-muted-foreground ${props.loading ? "animate-spin" : ""}`} />
            Refresh
            {props.data && <span className="ml-auto text-xs text-muted-foreground">{props.data.loadedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="gap-2.5 px-2.5 py-1.5 text-sm">
              <Timer className="size-4 text-muted-foreground" />
              Auto refresh
              <span className="ml-auto text-xs text-muted-foreground">{props.auto === "0" ? "Off" : `${props.auto} min`}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={props.auto} onValueChange={props.onAuto}>
                <DropdownMenuRadioItem value="0">Off</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="2">Every 2 min</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="5">Every 5 min</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="15">Every 15 min</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {rate && <div className="px-2.5 pt-0.5 pb-1 text-[11px] text-muted-foreground">API {rate.remaining}/{rate.limit} left this hour</div>}
        </div>
        <DropdownMenuSeparator className="m-0" />
        <div className="p-1">
          <DropdownMenuItem onSelect={() => props.onTab("privacy")} className="gap-2.5 px-2.5 py-1.5 text-sm">
            <ShieldCheck className="size-4 text-muted-foreground" />Privacy
          </DropdownMenuItem>
          {canInstall && (
            <DropdownMenuItem onSelect={install} className="gap-2.5 px-2.5 py-1.5 text-sm">
              <Download className="size-4 text-muted-foreground" />Install app
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={props.onSignOut} className="gap-2.5 px-2.5 py-1.5 text-sm">
            <LogOut className="size-4 text-muted-foreground" />Sign out
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* ---------- contribution tiles ---------- */
// GitHub's own totals only count commits that reached a default branch and leave out
// private work it won't itemise, so PRs / reviews / issues come from search instead.
function ContribStats({ c }: { c: Contributions }) {
  const tiles: [string, number, string][] = [
    ["Commits", c.commits, "on default branches"],
    ["Pull requests", c.prsOpened ?? c.prs, "opened"],
    ["Reviews", c.prsReviewed ?? c.reviews, "PRs reviewed"],
    ["Issues", c.issuesOpened ?? c.issues, "opened"],
  ]
  return (
    <div className="grid grid-cols-2 content-start gap-3 sm:grid-cols-4 xl:grid-cols-2">
      {tiles.map(([l, v, sub]) => (
        <div key={l} className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{l}</div>
          <div className="text-xl font-semibold tabular-nums">{v.toLocaleString()}</div>
          <div className="text-xs text-muted-foreground">{sub}</div>
        </div>
      ))}
      {c.restricted > 0 && (
        <p className="col-span-full flex gap-1.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3 shrink-0" />
          <span>
            <b className="font-medium text-foreground tabular-nums">{c.restricted.toLocaleString()}</b> of the {c.total.toLocaleString()} are in private repos
            that GitHub only reports as a total, so they aren’t split into the numbers above.
          </span>
        </p>
      )}
    </div>
  )
}

/* ---------- body ---------- */
const count = <T,>(s: Section<T>, fn: (d: T) => number) => (s.ok ? fn(s.data) : null)

function Body({ data, token, setData, tab, setTab, fbPr, navigate, nav }: {
  data: Dashboard; token: string; setData: (d: Dashboard) => void
  tab: string; setTab: (t: string) => void; fbPr: string | null; navigate: (r: Route, o?: { replace?: boolean }) => void; nav: NavItem[]
}) {
  const openFeedback = (id: string) => {
    const pr = data.myPrs.ok ? data.myPrs.data.items.find((p) => p.id === id) : undefined
    navigate({ tab: "feedback", pr: pr ? prKey(pr) : null })
  }
  const openConflicts = (pr: PullRequest) => navigate({ tab: "conflicts", pr: prKey(pr) })
  const leaveConflicts = () => (history.state?.ghqv ? history.back() : navigate({ tab: "prs", pr: null }, { replace: true }))
  const current = tab === "conflicts" ? { id: "conflicts", label: "Merge conflicts", icon: GitMerge, count: null } : nav.find((n) => n.id === tab) ?? nav[0]
  const reviewN = count(data.reviewPrs, (d) => d.total)
  const myPrN = count(data.myPrs, (d) => d.total)
  const assignedN = count(data.assigned, (d) => d.total)
  const notifN = count(data.notifications, (d) => d.length)
  const repos = data.repos.ok ? data.repos.data : []
  const myPrs = data.myPrs.ok ? data.myPrs.data.items : []
  const unresolvedN = myPrs.reduce((a, p) => a + p.unresolvedThreads, 0)

  const hidden = useHidden()
  const [showHidden, setShowHidden] = useState(false)
  // forget hides for PRs that closed or changed (only when we have the full list of open PRs)
  useEffect(() => { if (data.myPrs.ok && data.myPrs.data.items.length >= data.myPrs.data.total) hidden.prune(data.myPrs.data.items) }, [data.myPrs]) // eslint-disable-line react-hooks/exhaustive-deps
  const attentionAll = useMemo(() => {
    if (!data.myPrs.ok) return []
    return data.myPrs.data.items.filter(
      (p) => !p.isDraft && (p.unresolvedThreads > 0 || p.checks === "FAILURE" || p.checks === "ERROR" || p.reviewDecision === "CHANGES_REQUESTED" || p.mergeable === "CONFLICTING"),
    )
  }, [data.myPrs])
  const needsAttention = attentionAll.filter((p) => !hidden.isHidden(p))
  const hiddenPrs = attentionAll.filter((p) => hidden.isHidden(p))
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
    <Tabs value={tab} onValueChange={setTab} className="gap-4 md:gap-6">
      <h1 className="flex items-center gap-2 text-lg font-semibold md:hidden">
        <current.icon className="size-5 text-muted-foreground" />
        {current.label}
        {!!current.count && <Badge className="h-5 px-1.5 text-[11px]">{current.count}</Badge>}
      </h1>
      <div className="hidden overflow-x-auto md:block">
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
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-6">
          {stats.map((s) => (
            <button key={s.label} onClick={() => setTab(s.tab)} className="text-left">
              <Card size="sm" className="h-full transition-colors hover:bg-accent/50">
                <CardHeader>
                  <CardDescription className="flex items-center justify-between">
                    {s.label}
                    <s.icon className="size-4" />
                  </CardDescription>
                  <div className={`text-2xl leading-tight md:text-3xl font-semibold tabular-nums ${s.hot ? "text-[color:var(--series-1)]" : ""}`}>
                    {s.value ?? "–"}
                  </div>
                  <p className="text-xs text-muted-foreground">{s.sub}</p>
                </CardHeader>
              </Card>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Waiting on your review</CardTitle>
              <CardDescription>Pull requests where you’re a requested reviewer</CardDescription>
              <CardAction><Button variant="ghost" size="sm" onClick={() => setTab("prs")}>View all</Button></CardAction>
            </CardHeader>
            <CardContent>
              {!data.reviewPrs.ok ? <SectionError error={data.reviewPrs.error} /> :
                data.reviewPrs.data.items.length ? <ul>{data.reviewPrs.data.items.slice(0, 5).map((p) => <PrRow key={p.id} pr={p} showAuthor onOpenConflicts={openConflicts} />)}</ul> :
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
                <>
                  {needsAttention.length ? <ul>{needsAttention.slice(0, 5).map((p) => <PrRow key={p.id} pr={p} onOpenFeedback={openFeedback} onOpenConflicts={openConflicts} onHide={hidden.hide} />)}</ul> :
                    <Empty>{readyToMerge.length ? `All clear — ${readyToMerge.length} PR${readyToMerge.length > 1 ? "s" : ""} ready to merge` : "All clear"}</Empty>}
                  {hiddenPrs.length > 0 && (
                    <div className="mt-2 border-t pt-2">
                      <button onClick={() => setShowHidden(!showHidden)} className="inline-flex items-center gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground">
                        <EyeOff className="size-3.5" />{hiddenPrs.length} hidden · {showHidden ? "hide them" : "show"}
                      </button>
                      {showHidden && (
                        <ul className="mt-1">{hiddenPrs.map((p) => <PrRow key={p.id} pr={p} hiddenMode={hidden.modeOf(p)} onUnhide={(pr) => hidden.unhide(pr.id)} />)}</ul>
                      )}
                    </div>
                  )}
                </>}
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
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-[auto_minmax(0,1fr)]">
                <Heatmap data={data.contributions.data} />
                <ContribStats c={data.contributions.data} />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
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
        {data.myPrs.ok ? <FeedbackTab prs={myPrs} token={token} loadedAt={data.loadedAt} selectedKey={fbPr}
          onSelect={(key, replace) => navigate({ tab: "feedback", pr: key }, { replace })} /> : <SectionError error={data.myPrs.error} />}
      </TabsContent>

      {/* ---------- MERGE CONFLICTS (one PR) ---------- */}
      <TabsContent value="conflicts">
        {tab === "conflicts" && fbPr && (
          <ConflictsView prKey={fbPr} token={token} onBack={leaveConflicts}
            prs={[...(data.myPrs.ok ? data.myPrs.data.items : []), ...(data.reviewPrs.ok ? data.reviewPrs.data.items : [])]} />
        )}
      </TabsContent>

      {/* ---------- PULL REQUESTS ---------- */}
      <TabsContent value="prs" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Review requests</CardTitle>
            <CardDescription>{reviewN ?? 0} open</CardDescription>
            <CardAction><ExtLink href={`https://github.com/pulls/review-requested`} /></CardAction>
          </CardHeader>
          <CardContent>
            {!data.reviewPrs.ok ? <SectionError error={data.reviewPrs.error} /> :
              data.reviewPrs.data.items.length ? <ul>{data.reviewPrs.data.items.map((p) => <PrRow key={p.id} pr={p} showAuthor onOpenConflicts={openConflicts} />)}</ul> : <Empty>No reviews waiting on you 🎉</Empty>}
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
                data.myPrs.data.items.length ? <ul>{data.myPrs.data.items.map((p) => <PrRow key={p.id} pr={p} onOpenFeedback={openFeedback} onOpenConflicts={openConflicts} />)}</ul> : <Empty>No open PRs</Empty>}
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
      <TabsContent value="issues" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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
      <TabsContent value="activity" className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Separator />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  )
}
