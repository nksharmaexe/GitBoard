// Fake GitHub API for the GitBoard demo video. Everything here is invented.
(function () {
  const H = 3600e3, D = 24 * H, now = Date.now()
  const iso = (ms) => new Date(now - ms).toISOString()
  const COLORS = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed", "#0891b2", "#ca8a04", "#dc2626"]
  const avatar = (name, i, ini) => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${COLORS[i % COLORS.length]}"/><text x="40" y="52" font-family="Helvetica,Arial" font-size="32" font-weight="700" fill="#fff" text-anchor="middle">${ini || name.slice(0, 1).toUpperCase() + (name.split(/[-_]/)[1] || "").slice(0, 1).toUpperCase()}</text></svg>`)
  const P = (login, i, ini) => ({ login, avatarUrl: avatar(login, i, ini) })
  const me = P("dev-x-naruto", 6, "N")
  const maya = P("maya-chen", 1), dev = P("dev-patel", 2), jo = P("jo-okafor", 3), lena = P("lena-fischer", 4), kai = P("kai-tanaka", 5)

  const pr = (o) => Object.assign({
    isDraft: false, createdAt: iso(5 * D), updatedAt: iso(3 * H), mergedAt: null, additions: 120, deletions: 34, changedFiles: 6,
    reviewDecision: "REVIEW_REQUIRED", mergeable: "MERGEABLE", author: me, comments: { totalCount: 2 }, labels: { nodes: [] },
    commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
    reviewThreads: { nodes: [] }, latestOpinionatedReviews: { nodes: [] },
  }, o)
  const threads = (n, resolved = 0) => ({ nodes: Array.from({ length: n + resolved }, (_, i) => ({ isResolved: i >= n })) })
  const ci = (state) => ({ nodes: [{ commit: { statusCheckRollup: { state } } }] })
  const L = (name, color) => ({ name, color })
  const url = (repo, n) => `https://github.com/${repo}/pull/${n}`

  const mine = [
    pr({ id: "PR_cart", number: 412, title: "Persist cart across sessions with IndexedDB", url: url("acme/storefront", 412), repository: { nameWithOwner: "acme/storefront" },
      reviewDecision: "CHANGES_REQUESTED", reviewThreads: threads(4, 2), additions: 342, deletions: 58, changedFiles: 9, updatedAt: iso(40 * 60e3),
      latestOpinionatedReviews: { nodes: [{ state: "CHANGES_REQUESTED", author: maya }, { state: "COMMENTED", author: dev }] }, labels: { nodes: [L("feature", "1d76db")] }, comments: { totalCount: 5 } }),
    pr({ id: "PR_rate", number: 87, title: "Add rate limiting to the public API", url: url("acme/api-gateway", 87), repository: { nameWithOwner: "acme/api-gateway" },
      mergeable: "CONFLICTING", reviewThreads: threads(1), commits: ci("FAILURE"), additions: 210, deletions: 12, updatedAt: iso(2 * H),
      latestOpinionatedReviews: { nodes: [{ state: "COMMENTED", author: jo }] }, labels: { nodes: [L("backend", "5319e7")] } }),
    pr({ id: "PR_dark", number: 156, title: "Dark mode tokens for the button family", url: url("acme/design-system", 156), repository: { nameWithOwner: "acme/design-system" },
      reviewDecision: "APPROVED", additions: 88, deletions: 40, updatedAt: iso(5 * H),
      latestOpinionatedReviews: { nodes: [{ state: "APPROVED", author: lena }, { state: "APPROVED", author: kai }] } }),
    pr({ id: "PR_docs", number: 9, title: "Update README with setup steps", url: url("dev-x-naruto/dotfiles", 9), repository: { nameWithOwner: "dev-x-naruto/dotfiles" },
      reviewDecision: "CHANGES_REQUESTED", additions: 4, deletions: 1, changedFiles: 1, updatedAt: iso(61 * D), commits: ci("SUCCESS"),
      latestOpinionatedReviews: { nodes: [{ state: "CHANGES_REQUESTED", author: kai }] } }),
    pr({ id: "PR_search", number: 418, title: "Search: debounce queries and cache results", url: url("acme/storefront", 418), repository: { nameWithOwner: "acme/storefront" },
      isDraft: true, commits: ci("PENDING"), additions: 96, deletions: 20, updatedAt: iso(26 * H) }),
    pr({ id: "PR_metrics", number: 91, title: "Export request metrics to Prometheus", url: url("acme/api-gateway", 91), repository: { nameWithOwner: "acme/api-gateway" },
      reviewDecision: "APPROVED", additions: 150, deletions: 9, updatedAt: iso(30 * H),
      latestOpinionatedReviews: { nodes: [{ state: "APPROVED", author: jo }] } }),
  ]
  const review = [
    pr({ id: "R1", number: 421, title: "Checkout: support Apple Pay on web", url: url("acme/storefront", 421), repository: { nameWithOwner: "acme/storefront" }, author: maya, updatedAt: iso(25 * 60e3), additions: 512, deletions: 77, labels: { nodes: [L("payments", "fbca04")] } }),
    pr({ id: "R2", number: 160, title: "Tooltip: respect prefers-reduced-motion", url: url("acme/design-system", 160), repository: { nameWithOwner: "acme/design-system" }, author: lena, updatedAt: iso(3 * H), additions: 31, deletions: 6 }),
    pr({ id: "R3", number: 93, title: "Retry upstream calls with jittered backoff", url: url("acme/api-gateway", 93), repository: { nameWithOwner: "acme/api-gateway" }, author: dev, updatedAt: iso(7 * H), commits: ci("PENDING") }),
  ]
  const merged = [
    ["Lazy-load product images", "acme/storefront", 405, 1], ["Fix flaky auth test", "acme/api-gateway", 84, 2], ["Typography scale v2", "acme/design-system", 151, 4],
    ["Upgrade to React 19", "acme/storefront", 399, 6], ["Health check endpoint", "acme/api-gateway", 80, 9],
  ].map(([t, r, n, d], i) => pr({ id: "M" + i, number: n, title: t, url: url(r, n), repository: { nameWithOwner: r }, mergedAt: iso(d * D), updatedAt: iso(d * D), reviewDecision: "APPROVED" }))
  const issue = (id, n, title, repo, author, labels, ago) => ({ id, number: n, title, url: `https://github.com/${repo}/issues/${n}`, createdAt: iso(ago * 3), updatedAt: iso(ago), author, repository: { nameWithOwner: repo }, comments: { totalCount: 3 }, labels: { nodes: labels } })
  const assigned = [
    issue("I1", 377, "Cart badge doesn't update after removing an item", "acme/storefront", maya, [L("bug", "d73a4a")], 4 * H),
    issue("I2", 72, "Document the rate-limit headers", "acme/api-gateway", jo, [L("docs", "0075ca")], 20 * H),
    issue("I3", 148, "Focus ring is invisible on dark surfaces", "acme/design-system", lena, [L("a11y", "7057ff"), L("bug", "d73a4a")], 2 * D),
    issue("I4", 381, "Add skeletons to the order history page", "acme/storefront", dev, [L("good first issue", "7057ff")], 3 * D),
  ]
  const created = [issue("I5", 76, "Gateway returns 500 on malformed JSON", "acme/api-gateway", me, [L("bug", "d73a4a")], 6 * D)]

  // contribution calendar: 53 weeks, busier on weekdays, a quieter December week
  let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  const weeks = []; const start = new Date(now - 364 * D); start.setDate(start.getDate() - start.getDay())
  let total = 0
  for (let w = 0; w < 53; w++) {
    const days = []
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getTime() + (w * 7 + d) * D)
      if (date.getTime() > now) break
      const weekday = d > 0 && d < 6
      const r = rnd()
      const c = r < (weekday ? 0.12 : 0.6) ? 0 : Math.round((weekday ? 3 : 1) + rnd() * (weekday ? 9 : 4) * (w > 30 ? 1.3 : 1))
      total += c
      days.push({ date: date.toISOString().slice(0, 10), contributionCount: c, weekday: d })
    }
    weeks.push({ contributionDays: days })
  }

  const repo = (name, lang, stars, pushed, extra) => Object.assign({ id: name.length * 1000 + stars, name: name.split("/")[1], full_name: name, html_url: "https://github.com/" + name, description: null, private: false, fork: false, archived: false, language: lang, stargazers_count: stars, forks_count: Math.round(stars / 6), open_issues_count: Math.round(stars / 20), pushed_at: iso(pushed), updated_at: iso(pushed), owner: { login: name.split("/")[0] } }, extra || {})
  const repos = [
    repo("acme/storefront", "TypeScript", 842, 40 * 60e3, { description: "The Acme web shop", private: true }),
    repo("acme/api-gateway", "Go", 391, 2 * H, { description: "Edge API, auth and rate limiting", private: true }),
    repo("acme/design-system", "TypeScript", 1260, 5 * H, { description: "Acme UI components and tokens" }),
    repo("acme/mobile-app", "Kotlin", 214, 2 * D, { private: true }),
    repo("acme/data-pipeline", "Python", 133, 4 * D, { private: true }),
    repo("dev-x-naruto/dotfiles", "Shell", 48, 61 * D),
    repo("dev-x-naruto/advent-of-code", "Rust", 22, 300 * D),
    repo("acme/infra", "HCL", 67, 6 * D, { private: true }),
    repo("dev-x-naruto/blog", "MDX", 15, 40 * D),
  ]
  const notif = (id, title, type, repoName, reason, ago, n) => ({ id, unread: true, reason, updated_at: iso(ago), subject: { title, type, url: `https://api.github.com/repos/${repoName}/${type === "Issue" ? "issues" : "pulls"}/${n}` }, repository: { full_name: repoName, html_url: "https://github.com/" + repoName, owner: { avatar_url: avatar(repoName.split("/")[0], 6) } } })
  const notifications = [
    notif("n1", "Checkout: support Apple Pay on web", "PullRequest", "acme/storefront", "review_requested", 25 * 60e3, 421),
    notif("n2", "Persist cart across sessions with IndexedDB", "PullRequest", "acme/storefront", "comment", 40 * 60e3, 412),
    notif("n3", "Cart badge doesn't update after removing an item", "Issue", "acme/storefront", "assign", 4 * H, 377),
    notif("n4", "Add rate limiting to the public API", "PullRequest", "acme/api-gateway", "ci_activity", 2 * H, 87),
    notif("n5", "Tooltip: respect prefers-reduced-motion", "PullRequest", "acme/design-system", "review_requested", 3 * H, 160),
  ]
  const ev = (id, type, repoName, ago, payload) => ({ id, type, created_at: iso(ago), repo: { name: repoName }, payload })
  const events = [
    ev("e1", "PushEvent", "acme/storefront", 40 * 60e3, { size: 3, ref: "refs/heads/cart-persistence" }),
    ev("e2", "PullRequestReviewEvent", "acme/design-system", 3 * H, { pull_request: { number: 158 } }),
    ev("e3", "PushEvent", "acme/api-gateway", 2 * H, { size: 2, ref: "refs/heads/rate-limit" }),
    ev("e4", "IssueCommentEvent", "acme/storefront", 5 * H, { issue: { number: 377, title: "Cart badge doesn't update after removing an item" } }),
    ev("e5", "PullRequestEvent", "acme/api-gateway", 26 * H, { action: "opened", number: 91, pull_request: { number: 91, title: "Export request metrics to Prometheus" } }),
    ev("e6", "CreateEvent", "acme/storefront", 27 * H, { ref_type: "branch", ref: "search-debounce" }),
    ev("e7", "PullRequestEvent", "acme/storefront", 26 * H, { action: "closed", number: 405, pull_request: { number: 405, merged: true, title: "Lazy-load product images" } }),
    ev("e8", "WatchEvent", "acme/design-system", 2 * D, {}),
    ev("e9", "ReleaseEvent", "acme/design-system", 3 * D, { release: { tag_name: "v4.2.0" } }),
  ]

  // review threads for "Persist cart across sessions"
  const hunk = (lines) => "@@ -10,8 +10,9 @@\n" + lines.join("\n")
  const C = (id, author, body, h, state) => ({ id, body, url: "https://github.com/acme/storefront/pull/412", createdAt: iso(3 * H), diffHunk: h, author, pullRequestReview: { state: state || "COMMENTED", author } })
  const T = (id, path, line, comments, extra) => Object.assign({ id, isResolved: false, isOutdated: false, path, line, startLine: null, originalLine: line, originalStartLine: null, diffSide: "RIGHT", viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: true, comments: { totalCount: comments.length, nodes: comments } }, extra || {})
  const cartHunk = hunk([" export async function saveCart(cart: Cart) {", "+  const db = await openDB('acme', 1)", "+  let key = 'cart:' + cart.userId", "+  await db.put('carts', cart, key)", " }"])
  const fbThreads = [
    T("t1", "src/cart/storage.ts", 13, [C("c1", maya, "This writes on every keystroke in the quantity field. Please debounce it (blocking): on slow devices the UI stutters.", cartHunk, "CHANGES_REQUESTED")]),
    T("t2", "src/cart/storage.ts", 12, [C("c2", dev, "`key` is never reassigned:\n\n```suggestion\n  const key = 'cart:' + cart.userId\n```", cartHunk)]),
    T("t3", "src/cart/useCart.ts", 41, [
      C("c3", dev, "What happens when the user signs in on another device? Do we merge the two carts?", hunk(["   const [cart, setCart] = useState<Cart>(empty)", "+  useEffect(() => { loadCart(user.id).then(setCart) }, [user.id])"])),
      C("c3b", me, "Right now the newest one wins. Merging is planned in #420.", ""),
    ]),
    T("t4", "src/cart/CartBadge.tsx", 8, [C("c4", maya, "nit: `aria-live=\"polite\"` would announce the count change to screen readers.", hunk(["   return (", "+    <span className=\"badge\">{count}</span>"]))]),
  ]
  const fbReviews = [{ id: "rv1", state: "CHANGES_REQUESTED", body: "Nice work overall! Two things before we merge: the write frequency, and a test for the migration path.", url: "https://github.com/acme/storefront/pull/412", submittedAt: iso(3 * H), author: maya }]
  const rateThreads = [T("t9", "internal/limit/bucket.go", 22, [C("c9", jo, "Should the bucket size come from config instead of a constant?", hunk(["+const burst = 20"]))])]

  // conflict data for api-gateway#87
  const patchOurs = "@@ -18,7 +18,12 @@ func NewRouter(cfg Config) *Router {\n \tr := chi.NewRouter()\n \tr.Use(middleware.RequestID)\n-\tr.Use(middleware.Logger)\n+\tr.Use(middleware.Logger)\n+\tr.Use(limit.PerIP(cfg.RateLimit))\n+\tr.Use(limit.Headers)\n \tr.Mount(\"/v1\", v1.Routes())\n }"
  const patchTheirs = "@@ -18,7 +18,9 @@ func NewRouter(cfg Config) *Router {\n \tr := chi.NewRouter()\n \tr.Use(middleware.RequestID)\n-\tr.Use(middleware.Logger)\n+\tr.Use(middleware.StructuredLogger(cfg.Log))\n+\tr.Use(middleware.Recoverer)\n \tr.Mount(\"/v1\", v1.Routes())\n }"
  const cfgOurs = "@@ -4,6 +4,8 @@ type Config struct {\n \tPort    int\n \tLog     LogConfig\n+\tRateLimit int `env:\"RATE_LIMIT\" default:\"100\"`\n+\tBurst     int `env:\"BURST\" default:\"20\"`\n }"
  const cfgTheirs = "@@ -4,6 +4,7 @@ type Config struct {\n \tPort    int\n \tLog     LogConfig\n+\tTimeout time.Duration `env:\"TIMEOUT\" default:\"10s\"`\n }"

  let replyN = 0
  const J = (d, s) => new Response(JSON.stringify(d), { status: s || 200, headers: { "content-type": "application/json", "x-ratelimit-remaining": "4962", "x-ratelimit-limit": "5000" } })
  window.fetch = async (u, opt) => {
    u = String(u)
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 120))
    const path = u.replace("https://api.github.com", "")
    if (path === "/user") return J({ login: me.login, name: "Naruto", avatar_url: me.avatarUrl, html_url: "https://github.com/dev-x-naruto", bio: null, company: "@acme", location: null, followers: 120, following: 40, public_repos: 18, total_private_repos: 9 })
    if (path.startsWith("/user/repos")) return J(repos)
    if (path.startsWith("/notifications/threads")) return new Response(null, { status: 205 })
    if (path.startsWith("/notifications")) return J(notifications)
    if (path.startsWith("/users/")) return J(events)
    if (path === "/repos/acme/api-gateway/pulls/87") return J({ html_url: "https://github.com/acme/api-gateway/pull/87", base: { ref: "main" }, head: { sha: "f00dcafe", ref: "rate-limit", label: "acme:rate-limit" }, mergeable: false, mergeable_state: "dirty" })
    if (path.startsWith("/repos/acme/api-gateway/compare/main...")) return J({ merge_base_commit: { sha: "b45e", commit: { committer: { date: iso(6 * D) } } }, behind_by: 7, ahead_by: 4, files: [
      { filename: "internal/router/router.go", status: "modified", patch: patchOurs },
      { filename: "internal/config/config.go", status: "modified", patch: cfgOurs },
      { filename: "internal/limit/bucket.go", status: "added", patch: "@@ -0,0 +1,3 @@\n+package limit\n+\n+const burst = 20" },
    ] })
    if (path.startsWith("/repos/acme/api-gateway/compare/b45e...")) return J({ files: [
      { filename: "internal/router/router.go", status: "modified", patch: patchTheirs },
      { filename: "internal/config/config.go", status: "modified", patch: cfgTheirs },
      { filename: "README.md", status: "modified", patch: "@@ -1,3 +1,3 @@\n-# gateway\n+# Acme API gateway" },
    ] })
    if (path.startsWith("/repos/acme/api-gateway/commits")) return J([
      { sha: "9c1e2f7a", html_url: "#", commit: { message: "Structured logging for every request", author: { name: "Jo Okafor", date: iso(2 * D) } }, author: { login: jo.login, avatar_url: jo.avatarUrl } },
      { sha: "71aa03be", html_url: "#", commit: { message: "Configurable upstream timeout", author: { name: "Dev Patel", date: iso(3 * D) } }, author: { login: dev.login, avatar_url: dev.avatarUrl } },
    ])
    if (path === "/graphql") {
      const b = JSON.parse(opt.body), q = b.query
      if (q.includes("addPullRequestReviewThreadReply")) return J({ data: { addPullRequestReviewThreadReply: { comment: Object.assign(C("reply" + ++replyN, me, b.variables.body, ""), { createdAt: new Date().toISOString() }) } } })
      if (q.includes("unresolveReviewThread")) return J({ data: { unresolveReviewThread: { thread: { id: b.variables.id, isResolved: false } } } })
      if (q.includes("resolveReviewThread")) return J({ data: { resolveReviewThread: { thread: { id: b.variables.id, isResolved: true } } } })
      if (q.includes("viewerCanReply")) return J({ data: { nodes: b.variables.ids.map((id) => ({ id, reviews: { nodes: id === "PR_cart" ? fbReviews : [] }, reviewThreads: { nodes: id === "PR_cart" ? fbThreads : id === "PR_rate" ? rateThreads : [] } })) } })
      if (q.includes("contributionsCollection")) return J({ data: { user: { contributionsCollection: { totalCommitContributions: Math.round(total * 0.62), totalPullRequestContributions: 96, totalPullRequestReviewContributions: 141, totalIssueContributions: 38, restrictedContributionsCount: 0, contributionCalendar: { totalContributions: total, weeks } } }, prs: { issueCount: 118 }, reviews: { issueCount: 163 }, issues: { issueCount: 41 } } })
      return J({ data: { mine: { issueCount: mine.length, nodes: mine }, review: { issueCount: review.length, nodes: review }, merged: { nodes: merged }, assigned: { issueCount: assigned.length, nodes: assigned }, created: { issueCount: created.length, nodes: created } } })
    }
    return J([])
  }
  // fresh start for every recording
  try { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ghqv_theme", "light") } catch { /* */ }
})()
