const API = "https://api.github.com"
const TOKEN_KEY = "ghqv_token"

export class GhError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface RateInfo { remaining: number; limit: number; reset: number }
let lastRate: RateInfo | null = null
export const getRate = () => lastRate

export function loadToken(): string | null {
  try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) } catch { return null }
}
export function saveToken(token: string, remember: boolean) {
  try { (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token) } catch { /* storage blocked */ }
}
export function clearToken() {
  try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY) } catch { /* storage blocked */ }
}

async function request<T>(token: string, url: string, init: RequestInit = {}): Promise<{ data: T; link: string | null }> {
  const res = await fetch(url.startsWith("http") ? url : API + url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers || {}),
    },
  })
  const rem = res.headers.get("x-ratelimit-remaining")
  if (rem) lastRate = { remaining: +rem, limit: +(res.headers.get("x-ratelimit-limit") || 0), reset: +(res.headers.get("x-ratelimit-reset") || 0) }
  if (!res.ok) throw new GhError(res.status, `${res.status} ${(await res.text()).slice(0, 200)}`)
  const data = res.status === 204 || res.status === 205 ? (null as T) : ((await res.json()) as T)
  return { data, link: res.headers.get("link") }
}

async function paginate<T>(token: string, path: string, maxPages = 5): Promise<T[]> {
  let out: T[] = []
  let url: string | null = API + path
  for (let i = 0; i < maxPages && url; i++) {
    const { data, link }: { data: T[]; link: string | null } = await request<T[]>(token, url)
    out = out.concat(data)
    const m: RegExpMatchArray | null | undefined = link?.match(/<([^>]+)>;\s*rel="next"/)
    url = m ? m[1] : null
  }
  return out
}

async function graphql<T>(token: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const { data } = await request<{ data: T; errors?: { message: string }[] }>(token, "/graphql", {
    method: "POST",
    body: JSON.stringify({ query, variables }),
  })
  if (data.errors?.length && !data.data) throw new GhError(400, data.errors[0].message)
  return data.data
}

/* ---------- names from URLs ---------- */
// Owner/repo/number can come from a link (#feedback/… or #conflicts/…), so check their shape
// before they go into an API path. GitHub owners: letters, digits, hyphens; repos also . and _.
const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/
const REPO_RE = /^[A-Za-z0-9_.-]{1,100}$/
/** "owner/repo/123" → parts, or null if any part isn't a valid GitHub name / PR number. */
export function parsePrKey(key: string): { owner: string; repo: string; number: number } | null {
  const [owner, repo, n, ...extra] = key.split("/")
  if (extra.length || !owner || !repo || !n) return null
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo) || repo === "." || repo === ".." || !/^[1-9]\d{0,9}$/.test(n)) return null
  return { owner, repo, number: Number(n) }
}

/* ---------- types ---------- */
export interface User {
  login: string; name: string | null; avatar_url: string; html_url: string; bio: string | null
  company: string | null; location: string | null; followers: number; following: number
  public_repos: number; total_private_repos?: number
}
export interface Repo {
  id: number; name: string; full_name: string; html_url: string; description: string | null
  private: boolean; fork: boolean; archived: boolean; language: string | null
  stargazers_count: number; forks_count: number; open_issues_count: number
  pushed_at: string | null; updated_at: string; topics?: string[]; owner: { login: string }
}
export interface Label { name: string; color: string }
export type CheckState = "SUCCESS" | "FAILURE" | "ERROR" | "PENDING" | "EXPECTED" | null
export interface PullRequest {
  id: string; number: number; title: string; url: string; isDraft: boolean
  createdAt: string; updatedAt: string; mergedAt?: string | null
  state?: "OPEN" | "CLOSED" | "MERGED"; closedAt?: string | null
  additions: number; deletions: number; changedFiles: number
  reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN"
  author: { login: string; avatarUrl: string } | null
  repository: { nameWithOwner: string }
  comments: { totalCount: number }
  checks: CheckState
  labels: Label[]
  unresolvedThreads: number
  reviewers: { state: ReviewState; author: { login: string; avatarUrl: string } }[]
}
export type ReviewState = "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "DISMISSED" | "PENDING"
export interface Issue {
  id: string; number: number; title: string; url: string; createdAt: string; updatedAt: string
  author: { login: string; avatarUrl: string } | null
  repository: { nameWithOwner: string }
  comments: { totalCount: number }
  labels: Label[]
}
export interface Notification {
  id: string; unread: boolean; reason: string; updated_at: string
  subject: { title: string; url: string | null; type: string }
  repository: { full_name: string; html_url: string; owner: { avatar_url: string } }
}
export interface GhEvent {
  id: string; type: string; created_at: string; repo: { name: string }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any
}
export interface ContribDay { date: string; contributionCount: number; weekday: number }
export interface Contributions {
  total: number
  weeks: ContribDay[][]
  commits: number; prs: number; reviews: number; issues: number
  /** from search (counts every PR/issue the token can see, any branch) */
  prsOpened: number | null; prsReviewed: number | null; issuesOpened: number | null
  /** contributions in private repos GitHub won't itemise for this token */
  restricted: number
}

export type Section<T> = { ok: true; data: T } | { ok: false; error: GhError | Error }

export interface Dashboard {
  user: User
  repos: Section<Repo[]>
  myPrs: Section<{ total: number; items: PullRequest[] }>
  reviewPrs: Section<{ total: number; items: PullRequest[] }>
  mergedPrs: Section<PullRequest[]>
  assigned: Section<{ total: number; items: Issue[] }>
  created: Section<{ total: number; items: Issue[] }>
  notifications: Section<Notification[]>
  events: Section<GhEvent[]>
  contributions: Section<Contributions>
  loadedAt: Date
}

const settle = <T,>(p: Promise<T>): Promise<Section<T>> =>
  p.then((data) => ({ ok: true as const, data }), (error) => ({ ok: false as const, error }))

/* ---------- GraphQL ---------- */
const PR_FIELDS = `
  id number title url state isDraft createdAt updatedAt mergedAt closedAt additions deletions changedFiles reviewDecision mergeable
  author { login avatarUrl } repository { nameWithOwner } comments { totalCount }
  labels(first: 6) { nodes { name color } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
  reviewThreads(first: 100) { nodes { isResolved } }
  latestOpinionatedReviews(first: 10) { nodes { state author { login avatarUrl } } }`
const ISSUE_FIELDS = `
  id number title url createdAt updatedAt author { login avatarUrl } repository { nameWithOwner }
  comments { totalCount } labels(first: 6) { nodes { name color } }`

const SEARCH_QUERY = `
query($mine: String!, $review: String!, $merged: String!, $assigned: String!, $created: String!) {
  mine: search(query: $mine, type: ISSUE, first: 50) { issueCount nodes { ... on PullRequest { ${PR_FIELDS} } } }
  review: search(query: $review, type: ISSUE, first: 50) { issueCount nodes { ... on PullRequest { ${PR_FIELDS} } } }
  merged: search(query: $merged, type: ISSUE, first: 15) { nodes { ... on PullRequest { ${PR_FIELDS} } } }
  assigned: search(query: $assigned, type: ISSUE, first: 50) { issueCount nodes { ... on Issue { ${ISSUE_FIELDS} } } }
  created: search(query: $created, type: ISSUE, first: 50) { issueCount nodes { ... on Issue { ${ISSUE_FIELDS} } } }
}`

const CONTRIB_QUERY = `
query($login: String!, $prs: String!, $reviews: String!, $issues: String!) {
  user(login: $login) { contributionsCollection {
    totalCommitContributions totalPullRequestContributions totalPullRequestReviewContributions totalIssueContributions
    restrictedContributionsCount
    contributionCalendar { totalContributions weeks { contributionDays { date contributionCount weekday } } }
  } }
  prs: search(query: $prs, type: ISSUE) { issueCount }
  reviews: search(query: $reviews, type: ISSUE) { issueCount }
  issues: search(query: $issues, type: ISSUE) { issueCount }
}`

/* eslint-disable @typescript-eslint/no-explicit-any */
function toPr(n: any): PullRequest {
  return {
    ...n,
    labels: n.labels?.nodes ?? [],
    checks: n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null,
    unresolvedThreads: (n.reviewThreads?.nodes ?? []).filter((t: { isResolved: boolean }) => !t.isResolved).length,
    reviewers: (n.latestOpinionatedReviews?.nodes ?? []).filter((r: any) => r?.author),
  }
}
const toIssue = (n: any): Issue => ({ ...n, labels: n.labels?.nodes ?? [] })
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ---------- all PRs, with filters (Pull requests tab) ---------- */
export type PrRole = "author" | "review-requested" | "reviewed-by" | "mentions"
export type PrStateFilter = "open" | "merged" | "closed" | "all"
export interface PrFilters {
  role: PrRole
  state: PrStateFilter
  repo: string | null
  review: "" | "approved" | "changes_requested" | "required" | "none"
  checks: "" | "success" | "failure" | "pending"
  draft: "" | "true" | "false"
  text: string
  sort: "updated-desc" | "created-desc" | "created-asc" | "comments-desc"
}
export const DEFAULT_PR_FILTERS: PrFilters = { role: "author", state: "open", repo: null, review: "", checks: "", draft: "", text: "", sort: "updated-desc" }

const STATE_Q: Record<PrStateFilter, string> = { open: "is:open", merged: "is:merged", closed: "is:closed is:unmerged", all: "" }

/** GitHub search query for these filters (without the state part when state is null). */
export function prSearchQuery(login: string, f: PrFilters, state: PrStateFilter | null = f.state) {
  const role = f.role === "reviewed-by" ? `reviewed-by:${login} -author:${login}` : `${f.role}:${login}`
  return [
    "is:pr", role,
    state ? STATE_Q[state] : "",
    f.repo && /^[\w.-]+\/[\w.-]+$/.test(f.repo) ? `repo:${f.repo}` : "",
    f.review ? `review:${f.review}` : "",
    f.checks ? `status:${f.checks}` : "",
    f.draft ? `draft:${f.draft}` : "",
    f.text.trim().slice(0, 200),
    `sort:${f.sort}`,
  ].filter(Boolean).join(" ")
}

const PR_SEARCH_QUERY = `
query($q: String!, $qOpen: String!, $qMerged: String!, $qClosed: String!, $after: String, $counts: Boolean!) {
  results: search(query: $q, type: ISSUE, first: 30, after: $after) {
    issueCount pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ${PR_FIELDS} } }
  }
  open: search(query: $qOpen, type: ISSUE, first: 0) @include(if: $counts) { issueCount }
  merged: search(query: $qMerged, type: ISSUE, first: 0) @include(if: $counts) { issueCount }
  closed: search(query: $qClosed, type: ISSUE, first: 0) @include(if: $counts) { issueCount }
}`

export interface PrSearchPage {
  items: PullRequest[]; total: number; cursor: string | null; hasMore: boolean
  counts: Record<"open" | "merged" | "closed", number> | null
}

/** One page (30) of PRs for the filters. With counts, also how many are open / merged / closed. */
export async function searchPrs(token: string, login: string, f: PrFilters, after: string | null = null, counts = true): Promise<PrSearchPage> {
  const d = await graphql<any>(token, PR_SEARCH_QUERY, { // eslint-disable-line @typescript-eslint/no-explicit-any
    q: prSearchQuery(login, f),
    qOpen: prSearchQuery(login, f, "open"), qMerged: prSearchQuery(login, f, "merged"), qClosed: prSearchQuery(login, f, "closed"),
    after, counts,
  })
  return {
    items: d.results.nodes.filter(Boolean).map(toPr),
    total: d.results.issueCount,
    cursor: d.results.pageInfo.endCursor,
    hasMore: d.results.pageInfo.hasNextPage,
    counts: counts ? { open: d.open.issueCount, merged: d.merged.issueCount, closed: d.closed.issueCount } : null,
  }
}

export async function fetchUser(token: string) {
  return (await request<User>(token, "/user")).data
}

export async function fetchDashboard(token: string): Promise<Dashboard> {
  const user = await fetchUser(token)
  const L = user.login
  const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)

  const searches = graphql<any>(token, SEARCH_QUERY, { // eslint-disable-line @typescript-eslint/no-explicit-any
    mine: `is:open is:pr author:${L} archived:false sort:updated-desc`,
    review: `is:open is:pr review-requested:${L} archived:false sort:updated-desc`,
    merged: `is:pr is:merged author:${L} sort:updated-desc`,
    assigned: `is:open is:issue assignee:${L} archived:false sort:updated-desc`,
    created: `is:open is:issue author:${L} archived:false sort:updated-desc`,
  })
  const s = await settle(searches)
  const pick = <T,>(fn: (d: any) => T): Section<T> => (s.ok ? { ok: true, data: fn(s.data) } : s) // eslint-disable-line @typescript-eslint/no-explicit-any

  const [repos, notifications, events, contributions] = await Promise.all([
    settle(paginate<Repo>(token, "/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member")),
    settle(request<Notification[]>(token, "/notifications?per_page=50").then((r) => r.data)),
    settle(request<GhEvent[]>(token, `/users/${L}/events?per_page=50`).then((r) => r.data)),
    settle(
      graphql<any>(token, CONTRIB_QUERY, { // eslint-disable-line @typescript-eslint/no-explicit-any
        login: L,
        prs: `is:pr author:${L} created:>=${yearAgo}`,
        reviews: `is:pr reviewed-by:${L} -author:${L} created:>=${yearAgo}`,
        issues: `is:issue author:${L} created:>=${yearAgo}`,
      }).then((d) => {
        const c = d.user.contributionsCollection
        return {
          total: c.contributionCalendar.totalContributions,
          weeks: c.contributionCalendar.weeks.map((w: { contributionDays: ContribDay[] }) => w.contributionDays),
          commits: c.totalCommitContributions,
          prs: c.totalPullRequestContributions,
          reviews: c.totalPullRequestReviewContributions,
          issues: c.totalIssueContributions,
          prsOpened: d.prs?.issueCount ?? null,
          prsReviewed: d.reviews?.issueCount ?? null,
          issuesOpened: d.issues?.issueCount ?? null,
          restricted: c.restrictedContributionsCount ?? 0,
        } satisfies Contributions
      }),
    ),
  ])

  return {
    user,
    repos,
    myPrs: pick((d) => ({ total: d.mine.issueCount, items: d.mine.nodes.filter(Boolean).map(toPr) })),
    reviewPrs: pick((d) => ({ total: d.review.issueCount, items: d.review.nodes.filter(Boolean).map(toPr) })),
    mergedPrs: pick((d) => d.merged.nodes.filter(Boolean).map(toPr)),
    assigned: pick((d) => ({ total: d.assigned.issueCount, items: d.assigned.nodes.filter(Boolean).map(toIssue) })),
    created: pick((d) => ({ total: d.created.issueCount, items: d.created.nodes.filter(Boolean).map(toIssue) })),
    notifications,
    events,
    contributions,
    loadedAt: new Date(),
  }
}

export async function markNotificationRead(token: string, id: string) {
  await request(token, `/notifications/threads/${id}`, { method: "PATCH" })
}

export function notificationUrl(n: Notification) {
  if (!n.subject.url) return n.repository.html_url
  return n.subject.url.replace("api.github.com/repos", "github.com").replace("/pulls/", "/pull/")
}

/* ---------- formatting ---------- */
export function ago(iso: string | null | undefined) {
  if (!iso) return ""
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "just now"
  const units: [number, string][] = [[31536000, "y"], [2592000, "mo"], [604800, "w"], [86400, "d"], [3600, "h"], [60, "m"]]
  for (const [d, l] of units) if (s >= d) return `${Math.floor(s / d)}${l} ago`
  return ""
}
export const compact = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n)

/* ---------- review feedback ---------- */
export interface ThreadComment {
  id: string; body: string; url: string; createdAt: string
  author: { login: string; avatarUrl: string } | null
  diffHunk: string
  pullRequestReview: { state: ReviewState; author: { login: string } | null } | null
}
export interface ReviewThread {
  id: string; isResolved: boolean; isOutdated: boolean; path: string
  line: number | null; startLine: number | null; originalLine: number | null; originalStartLine: number | null
  diffSide: "LEFT" | "RIGHT"
  viewerCanReply?: boolean; viewerCanResolve?: boolean; viewerCanUnresolve?: boolean
  comments: { totalCount: number; nodes: ThreadComment[] }
}
export interface Review {
  id: string; state: ReviewState; body: string; url: string; submittedAt: string | null
  author: { login: string; avatarUrl: string } | null
}
export interface PrFeedback { id: string; reviews: Review[]; threads: ReviewThread[] }

const COMMENT_FIELDS = `
fragment C on PullRequestReviewComment {
  id body url createdAt diffHunk author { login avatarUrl }
  pullRequestReview { state author { login } }
}`

const FEEDBACK_QUERY = `
query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {
    id
    reviews(last: 40) { nodes { id state body url submittedAt author { login avatarUrl } } }
    reviewThreads(first: 100) { nodes {
      id isResolved isOutdated path line startLine originalLine originalStartLine diffSide
      viewerCanReply viewerCanResolve viewerCanUnresolve
      comments(first: 30) { totalCount nodes { ...C } }
    } }
  } }
}
${COMMENT_FIELDS}`

export async function fetchFeedback(token: string, ids: string[]): Promise<Record<string, PrFeedback>> {
  const out: Record<string, PrFeedback> = {}
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 8) chunks.push(ids.slice(i, i + 8))
  await Promise.all(chunks.map(async (c) => {
    const d = await graphql<any>(token, FEEDBACK_QUERY, { ids: c })
    for (const n of d.nodes) {
      if (!n) continue
      out[n.id] = {
        id: n.id,
        reviews: (n.reviews?.nodes ?? []).filter(Boolean),
        threads: (n.reviewThreads?.nodes ?? []).filter(Boolean),
      }
    }
  }))
  return out
}

/* ---------- writes: reply / resolve (only when the user clicks) ---------- */
/** Like graphql(), but any error fails the call: a half-done write must not look like success. */
async function mutate<T>(token: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const { data } = await request<{ data: T; errors?: { message: string }[] }>(token, "/graphql", {
    method: "POST",
    body: JSON.stringify({ query, variables }),
  })
  if (data.errors?.length) throw new GhError(400, data.errors[0].message)
  return data.data
}

export async function replyToThread(token: string, threadId: string, body: string): Promise<ThreadComment> {
  const d = await mutate<{ addPullRequestReviewThreadReply: { comment: ThreadComment } }>(token, `
mutation($id: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $id, body: $body }) { comment { ...C } }
}
${COMMENT_FIELDS}`, { id: threadId, body })
  return d.addPullRequestReviewThreadReply.comment
}

export async function setThreadResolved(token: string, threadId: string, resolved: boolean): Promise<boolean> {
  const field = resolved ? "resolveReviewThread" : "unresolveReviewThread"
  const d = await mutate<Record<string, { thread: { isResolved: boolean } }>>(token, `
mutation($id: ID!) { ${field}(input: { threadId: $id }) { thread { id isResolved } } }`, { id: threadId })
  return d[field].thread.isResolved
}

/* ---------- merge conflicts ---------- */
// GitHub's API doesn't list conflicting files, so we work it out the way git would:
// diff merge-base → your branch and merge-base → base branch, then look for files
// (and line ranges) that both sides changed. Overlapping/adjacent edits = likely conflict.
export interface DiffHunk {
  header: string; oldStart: number; newStart: number; lines: string[]
  /** changed span in merge-base coordinates, in half-lines (line n = 2n, insertion before n = 2n-1) */
  span: [number, number] | null
}
export interface BaseCommit {
  sha: string; message: string; url: string; date: string | null
  author: { login: string; avatarUrl: string } | null; authorName: string | null
}
export interface ConflictFile {
  path: string
  reason: "overlap" | "deleted" | "both"   // overlapping lines · deleted on one side · touched on both, no overlap found
  ours: DiffHunk[]; theirs: DiffHunk[]
  pairs: { ours: DiffHunk[]; theirs: DiffHunk[] }[]
  oursStatus: string; theirsStatus: string
  patchMissing: boolean
  commits: BaseCommit[]
}
export interface ConflictReport {
  repo: string; number: number; url: string
  base: string; head: string; headLabel: string
  mergeable: boolean | null; mergeableState: string
  mergeBase: { sha: string; date: string | null }
  behindBy: number; aheadBy: number
  files: ConflictFile[]
  truncated: boolean
}

interface CompareFile { filename: string; previous_filename?: string; status: string; patch?: string }

export function parsePatch(patch: string | undefined): DiffHunk[] {
  if (!patch) return []
  const hunks: DiffHunk[] = []
  let cur: DiffHunk | null = null
  let oldLn = 0
  let lo = Infinity, hi = -Infinity
  const close = () => { if (cur) { cur.span = lo <= hi ? [lo, hi] : null; hunks.push(cur) } }
  for (const line of patch.split("\n")) {
    const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/)
    if (m) {
      close()
      cur = { header: m[3].trim(), oldStart: +m[1], newStart: +m[2], lines: [], span: null }
      oldLn = +m[1]; lo = Infinity; hi = -Infinity
      continue
    }
    if (!cur || line.startsWith("\\")) continue
    cur.lines.push(line)
    if (line[0] === "-") { lo = Math.min(lo, 2 * oldLn); hi = Math.max(hi, 2 * oldLn); oldLn++ }
    else if (line[0] === "+") { lo = Math.min(lo, 2 * oldLn - 1); hi = Math.max(hi, 2 * oldLn - 1) }
    else oldLn++
  }
  close()
  return hunks
}

// git treats touching edits (no unchanged line between them) as a conflict
const touches = (a: [number, number], b: [number, number]) => a[0] <= b[1] + 2 && b[0] <= a[1] + 2

export async function fetchConflicts(token: string, repo: string, number: number): Promise<ConflictReport> {
  const enc = encodeURIComponent
  if (!parsePrKey(`${repo}/${number}`)) throw new GhError(400, "That isn’t a valid repository or PR number.")
  const { data: pr } = await request<any>(token, `/repos/${repo}/pulls/${number}`)
  const base: string = pr.base.ref
  const { data: mine } = await request<any>(token, `/repos/${repo}/compare/${enc(base)}...${pr.head.sha}`)
  const mb = mine.merge_base_commit
  const { data: theirs } = await request<any>(token, `/repos/${repo}/compare/${mb.sha}...${enc(base)}`)

  const ours = new Map<string, CompareFile>()
  for (const f of (mine.files ?? []) as CompareFile[]) { ours.set(f.filename, f); if (f.previous_filename) ours.set(f.previous_filename, f) }

  const files: ConflictFile[] = []
  for (const t of (theirs.files ?? []) as CompareFile[]) {
    const o = ours.get(t.filename) ?? (t.previous_filename ? ours.get(t.previous_filename) : undefined)
    if (!o) continue
    const oh = parsePatch(o.patch), th = parsePatch(t.patch)
    const pairs: ConflictFile["pairs"] = []
    for (const a of oh) {
      if (!a.span) continue
      const hit = th.filter((b) => b.span && touches(a.span!, b.span))
      if (!hit.length) continue
      // merge into an existing pair if it shares a base-side hunk
      const existing = pairs.find((p) => p.theirs.some((b) => hit.includes(b)))
      if (existing) { existing.ours.push(a); for (const b of hit) if (!existing.theirs.includes(b)) existing.theirs.push(b) }
      else pairs.push({ ours: [a], theirs: hit })
    }
    const deleted = o.status === "removed" || t.status === "removed"
    files.push({
      path: o.filename === t.filename ? t.filename : `${o.filename} ↔ ${t.filename}`,
      reason: deleted ? "deleted" : pairs.length ? "overlap" : "both",
      ours: oh, theirs: th, pairs,
      oursStatus: o.status, theirsStatus: t.status,
      patchMissing: (!o.patch && o.status !== "removed") || (!t.patch && t.status !== "removed"),
      commits: [],
    })
  }
  const rank = { overlap: 0, deleted: 1, both: 2 } as const
  files.sort((a, b) => rank[a.reason] - rank[b.reason] || a.path.localeCompare(b.path))

  // who changed these files on the base branch since you branched off
  const since = mb.commit?.committer?.date ?? null
  await Promise.all(files.filter((f) => f.reason !== "both" || f.patchMissing).slice(0, 10).map(async (f) => {
    try {
      const q = `sha=${enc(base)}&path=${enc(f.path.split(" ↔ ").pop()!)}&per_page=5${since ? `&since=${enc(since)}` : ""}`
      const { data } = await request<any[]>(token, `/repos/${repo}/commits?${q}`)
      f.commits = data.filter((c) => c.sha !== mb.sha).map((c) => ({
        sha: c.sha, url: c.html_url, message: String(c.commit?.message ?? "").split("\n")[0],
        date: c.commit?.author?.date ?? null, authorName: c.commit?.author?.name ?? null,
        author: c.author ? { login: c.author.login, avatarUrl: c.author.avatar_url } : null,
      }))
    } catch { /* best effort */ }
  }))

  return {
    repo, number, url: pr.html_url, base, head: pr.head.ref, headLabel: pr.head.label,
    mergeable: pr.mergeable, mergeableState: pr.mergeable_state ?? "unknown",
    mergeBase: { sha: mb.sha, date: since },
    behindBy: mine.behind_by ?? 0, aheadBy: mine.ahead_by ?? 0,
    files,
    truncated: (mine.files?.length ?? 0) >= 300 || (theirs.files?.length ?? 0) >= 300,
  }
}
