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
  id number title url isDraft createdAt updatedAt mergedAt additions deletions changedFiles reviewDecision mergeable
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
query($login: String!) {
  user(login: $login) { contributionsCollection {
    totalCommitContributions totalPullRequestContributions totalPullRequestReviewContributions totalIssueContributions
    contributionCalendar { totalContributions weeks { contributionDays { date contributionCount weekday } } }
  } }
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

export async function fetchUser(token: string) {
  return (await request<User>(token, "/user")).data
}

export async function fetchDashboard(token: string): Promise<Dashboard> {
  const user = await fetchUser(token)
  const L = user.login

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
      graphql<any>(token, CONTRIB_QUERY, { login: L }).then((d) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        const c = d.user.contributionsCollection
        return {
          total: c.contributionCalendar.totalContributions,
          weeks: c.contributionCalendar.weeks.map((w: { contributionDays: ContribDay[] }) => w.contributionDays),
          commits: c.totalCommitContributions,
          prs: c.totalPullRequestContributions,
          reviews: c.totalPullRequestReviewContributions,
          issues: c.totalIssueContributions,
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
  comments: { totalCount: number; nodes: ThreadComment[] }
}
export interface Review {
  id: string; state: ReviewState; body: string; url: string; submittedAt: string | null
  author: { login: string; avatarUrl: string } | null
}
export interface PrFeedback { id: string; reviews: Review[]; threads: ReviewThread[] }

const FEEDBACK_QUERY = `
query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {
    id
    reviews(last: 40) { nodes { id state body url submittedAt author { login avatarUrl } } }
    reviewThreads(first: 100) { nodes {
      id isResolved isOutdated path line startLine originalLine originalStartLine diffSide
      comments(first: 30) { totalCount nodes {
        id body url createdAt diffHunk author { login avatarUrl }
        pullRequestReview { state author { login } }
      } }
    } }
  } }
}`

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
