# GitHub Quick View

A one-page dashboard for your GitHub: review requests, your PRs with CI and review status, unresolved review feedback (with suggested changes and syntax highlighting), issues, notifications, repositories and contribution activity.

Built with React, TypeScript, Vite, Tailwind CSS v4 and shadcn/ui.

## Run it

```bash
npm install      # once
npm run dev      # dev server at http://localhost:5173
```

Paste a GitHub personal access token on the sign-in screen. It stays in your browser and is only sent to `api.github.com`.

**Token:** GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic). Scopes: `repo`, `notifications`, and `read:org` for org repos. Fine-grained tokens work too, but can't read notifications.

## Build a standalone file

```bash
npm run build
```

Produces `dist/index.html`: one self-contained file (all JS, CSS and fonts inlined) you can double-click to open, no server needed.

## Project layout

```
src/
  main.tsx                 entry point
  App.tsx                  header, tabs, Overview / PRs / Issues / Inbox / Repos / Activity
  index.css                Tailwind + shadcn theme, chart palette, code highlighting colors
  lib/
    github.ts              GitHub REST + GraphQL calls, types, token storage
    highlight.ts           syntax highlighting (highlight.js), language detection, dedent
    utils.ts               cn() class helper
  components/
    ui/                    shadcn/ui components (generated; add more with `npx shadcn add <name>`)
    dash/
      login.tsx            token sign-in screen
      items.tsx            PR / issue rows, CI + review badges, empty/error states
      feedback.tsx         Review feedback tab: PR list + per-PR threads, suggestion diffs
      charts.tsx           contribution heatmap, monthly bar chart, language breakdown
      repos.tsx            searchable, sortable repository table
      activity.tsx         notifications list, recent activity timeline
```

## Keyboard shortcuts

- `R` – refresh
- `J` / `K` – next / previous PR in Review feedback
