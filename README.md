<p align="center">
  <a href="https://usegitboard.vercel.app"><img src="design/logo/gitboard-logo.svg" width="96" height="96" alt="GitBoard logo"></a>
</p>

<h1 align="center">GitBoard</h1>

<p align="center">A one-page dashboard for your GitHub work: what needs your review, how your PRs are doing, the feedback you still have to address, and why a PR has conflicts, without clicking through GitHub.</p>

**Use it now: [usegitboard.vercel.app](https://usegitboard.vercel.app)**. Paste a GitHub token and go; nothing to install. You can also install it as an app from there.

It runs entirely in your browser. There is no backend, no account and no tracking; your token is only sent to `api.github.com`. See [Privacy](#privacy).

[![GitBoard demo: overview, review feedback, reply & resolve, merge conflicts](docs/demo-poster.jpg)](https://usegitboard.vercel.app/demo.mp4)

▶ **[Watch the 70-second demo](https://usegitboard.vercel.app/demo.mp4)**: sign in, the overview, review feedback, reply & resolve, merge conflicts, hiding a PR, dark mode. Every person, repo and PR in it is made up.

Built with React, TypeScript, Vite, Tailwind CSS v4 and shadcn/ui.

## Features

- **Overview:** stat tiles, PRs waiting on your review, your PRs that need attention, contribution heatmap, unread notifications, languages.
  - Hide a PR you don't care about, here or in the Pull requests tab: **until something changes** (it comes back when the PR is updated), **for a week**, or **always**. Hidden PRs are one click away under "N hidden · show".
- **Review feedback:** every unresolved review thread on your PRs, one PR at a time.
  - Each comment is tagged **Blocking**, **Suggested change**, **Question**, **Comment** or **Nit**.
  - Suggested changes are shown as diffs, with syntax highlighting.
  - **Reply, Resolve, or Reply & resolve** right there, with markdown preview and quick replies. A thread you resolve stays (dimmed, with **Unresolve**) until you refresh, so a misclick is easy to undo.
  - Comments, reviews and whole files can be collapsed, or use **Collapse all**.
- **Merge conflicts:** click **Conflicts · view** on any PR to see which files clash with the base branch, both sides' changes next to each other, who changed them, and the git commands to fix it.
- **Pull requests:** every PR you created, were asked to review, reviewed, or were mentioned in, open, merged or closed, not just the latest few.
  - Filter by repository, review state, CI checks and drafts, search titles, and sort. Open / Merged / Closed counts update with your filters.
  - "Load more" pages through up to 1,000 results, and **Open this search on GitHub** opens the same search there. Press `/` to jump to the search box.
- **Issues / Inbox / Repositories / Activity:** CI and review badges, a notification inbox with mark-as-read, a sortable repo table, and an activity timeline.
- **Notes & to-do:** a to-do list with due dates (today/overdue tasks show as a badge on the tab) and Markdown notes with search, pinning and preview. Saved only in your browser and never sent anywhere; download everything as one Markdown file.
- **Git commands:** a cheat sheet of about 50 everyday commands (branches, cherry-pick, rebase, undo, stash, history…). Search by what you want to do ("undo last commit", "copy commit"), copy a command in one click, and see a warning on the risky ones.
- **Works on phones:** a mobile menu and layouts that fit small screens.
- **Real URLs:** every tab and PR has its own address (e.g. `#feedback/owner/repo/123`), so Back/Forward and bookmarks work.
- **Installable** as an app with its own window, and opens offline.
- Light and dark mode, auto refresh, keyboard shortcuts.

## Run it

```bash
npm install      # once
npm run dev      # dev server at http://localhost:5173
```

Paste a GitHub personal access token on the sign-in screen.

### Token

GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)**:

| Scope | Needed for |
|---|---|
| `repo` | private repos, PRs, reviews, CI status, replying to and resolving review threads |
| `notifications` | the Inbox tab |
| `read:org` | PRs and repos in your organisations |

- Give the token an **expiry date**.
- If your org uses SAML single sign-on, click **Configure SSO → Authorize** next to the token on GitHub.
- Fine-grained tokens also work, but GitHub doesn't let them read notifications. To reply and resolve, give them **Pull requests: Read and write**.

## Build

```bash
npm run build    # → dist/
npm run preview  # serve the build at http://localhost:4173
```

`dist/index.html` is one self-contained file (all JS, CSS and fonts inlined). Next to it are the app icons, `manifest.webmanifest` and `sw.js`. Paths are relative, so `dist/` can be hosted from any folder of any static host (GitHub Pages, Netlify, Vercel…).

Open the built app over `http(s)://`. Opening `dist/index.html` straight from disk works, but it can't be installed, and pages opened from disk can share browser storage with each other.

## Deploy to Vercel

`vercel.json` already sets the build (`npm run build` → `dist/`) and security headers:

- **Content-Security-Policy:** the page may only send requests to itself and `api.github.com`, so even an injected script couldn't send your token anywhere else. Images may only load from GitHub's own hosts.
- **No referrer**, no framing, no camera/mic/location.
- **No caching for `index.html` and `sw.js`**, so updates show up right away.

Push the repo to GitHub, then on vercel.com: **Add New → Project → Import** the repo → **Deploy**. Every push to `main` redeploys. The live site, [usegitboard.vercel.app](https://usegitboard.vercel.app), deploys from this repo's `main`. Or from the terminal: `npx vercel` (preview) and `npx vercel --prod`.

Leave Vercel Web Analytics and Speed Insights **off**: the privacy page promises no analytics.

## Install it as an app

Open a served build (`npm run preview`, or your hosted copy), then:

- **Chrome / Edge:** click **Install** in the header, or the install icon in the address bar. On a phone it's **Install app** in the ☰ menu.
- **Safari on Mac:** File → **Add to Dock**.
- **iPhone / iPad:** Share → **Add to Home Screen**.

It then opens in its own window. `sw.js` caches only the app's own files so it starts offline; nothing from `api.github.com` is ever cached. Installing needs `https://` or `localhost`. The dev server skips the service worker on purpose, so it never serves a stale page.

## Privacy

The full policy is in the app: click **Privacy** in the footer, in the ☰ menu, or on the sign-in screen. You can also go to `#privacy` directly. In short:

- **Stored in your browser:** only `ghqv_token` (your token), `ghqv_theme`, `ghqv_auto`, `ghqv_hidden` (PRs you hid), `ghqv_todos` and `ghqv_notes` (your to-dos and notes, kept when you sign out), and the `ghqv-shell-v2` offline cache of the app's own files. "Remember on this computer" is off by default, so the token is kept only until you close the tab.
- **GitHub data** is held in memory only and is gone when you reload or close the page.
- **Network:** `api.github.com` (with your token), `avatars.githubusercontent.com`, images in PR comments that GitHub hosts (others show as a link and aren't loaded), and the host serving the app. Nothing else: no analytics, fonts or third-party scripts.
- **Writes to GitHub:** only when you click: mark a notification as read, reply to a review thread (posted as you, visible to your team), and resolve / unresolve a review thread. Never approves, merges, pushes or deletes.
- **Removing it:** sign out, or use **Remove all data from this browser** on the privacy page. To stop the token working, revoke it on GitHub.

If you change what the app stores or which servers it contacts, update `src/components/dash/privacy.tsx` and its `PRIVACY_UPDATED` date, and this section.

## Security notes

- The token sits in browser storage as plain text, so anything else served from the same address and port can read it. Don't run untrusted projects on the same `localhost` port, and prefer a dedicated host or port for this app.
- Comment markdown is rendered without raw HTML, `javascript:` links are stripped, and highlighted code is escaped, so a malicious comment can't run scripts. Comment images from non-GitHub hosts are not loaded, so they can't track who reads them.
- Owner, repo and PR number in links (`#feedback/…`, `#conflicts/…`) are checked against GitHub's naming rules before they're used in an API request.
- Every npm dependency runs inside the page. Keep them few and run `npm audit` now and then.

## Project layout

```
index.html                 page shell, theme bootstrap, app/manifest links
vercel.json                Vercel build settings + security headers
docs/demo-poster.jpg       README preview image for the demo video
public/
  demo.mp4                 the demo video (served at /demo.mp4)
  manifest.webmanifest     app name, colours, icons, shortcuts (installable app)
  sw.js                    service worker: offline cache of the app's own files only
  icon-*.png, favicon.*   app icons (source artwork in design/logo/)
src/
  main.tsx                 entry point, registers the service worker in production
  App.tsx                  routing, header, mobile menu, tabs, Overview / PRs / Issues / Inbox / Repos / Activity
  index.css                Tailwind + shadcn theme, chart palette, code highlighting colours
  lib/
    github.ts              GitHub REST + GraphQL calls, types, token storage, conflict detection
    highlight.ts           syntax highlighting (highlight.js), language detection, dedent
    install.ts             "Install app" prompt handling
    utils.ts               cn() class helper
  components/logo.tsx      GitBoard logo
  components/
    ui/                    shadcn/ui components (add more with `npx shadcn add <name>`)
    dash/
      login.tsx            token sign-in screen
      items.tsx            PR / issue rows, CI + review badges, empty/error states
      feedback.tsx         Review feedback: PR list, threads, suggestion diffs, collapsing
      conflicts.tsx        Merge conflicts view for one PR
      privacy.tsx          Privacy page and "remove all data"
      charts.tsx           contribution heatmap, monthly bar chart, language breakdown
      repos.tsx            searchable, sortable repository table
      activity.tsx         notifications list, recent activity timeline
```

## URLs

| Address | Shows |
|---|---|
| `/` | Overview |
| `#feedback`, `#prs`, `#issues`, `#inbox`, `#repos`, `#activity` | that tab |
| `#feedback/<owner>/<repo>/<number>` | review feedback for one PR |
| `#conflicts/<owner>/<repo>/<number>` | merge conflicts for one PR |
| `#privacy` | privacy page (works signed out too) |

## Keyboard shortcuts

- `R`: refresh
- `J` / `K`: next / previous PR in Review feedback
- `/`: search pull requests (Pull requests tab)
- `C` / `E`: reply to / resolve the focused review thread (click a thread or Tab to it)
- `⌘↵` send reply, `⇧⌘↵` reply & resolve, `Esc` cancel
