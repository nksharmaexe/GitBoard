import { useCallback, useState } from "react"
import type { PullRequest } from "./github"

/**
 * PRs you've hidden from "Your PRs needing attention". Saved in this browser only (ghqv_hidden).
 * - change: hidden until the PR is updated (new commit, comment, review…), then it comes back
 * - week:   hidden for 7 days
 * - always: hidden until you unhide it
 */
export type HideMode = "change" | "week" | "always"
interface Entry { mode: HideMode; updatedAt?: string; until?: number }
type Store = Record<string, Entry>

const KEY = "ghqv_hidden"
const read = (): Store => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") } catch { return {} } }
const write = (s: Store) => {
  try { if (Object.keys(s).length) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY) } catch { /* blocked */ }
}

function active(e: Entry | undefined, pr: PullRequest) {
  if (!e) return false
  if (e.mode === "change") return e.updatedAt === pr.updatedAt
  if (e.mode === "week") return (e.until ?? 0) > Date.now()
  return true
}

export const HIDE_LABEL: Record<HideMode, string> = {
  change: "Until something changes",
  week: "For a week",
  always: "Always",
}

export function useHidden() {
  const [store, setStore] = useState<Store>(read)
  const update = (fn: (s: Store) => Store) => setStore((s) => { const n = fn({ ...s }); write(n); return n })

  const isHidden = useCallback((pr: PullRequest) => active(store[pr.id], pr), [store])
  const modeOf = useCallback((pr: PullRequest): HideMode | null => (active(store[pr.id], pr) ? store[pr.id].mode : null), [store])
  const hide = (pr: PullRequest, mode: HideMode) => update((s) => {
    s[pr.id] = mode === "change" ? { mode, updatedAt: pr.updatedAt } : mode === "week" ? { mode, until: Date.now() + 7 * 864e5 } : { mode }
    return s
  })
  const unhide = (id: string) => update((s) => { delete s[id]; return s })
  /** Forget entries that expired, or whose PR is no longer open. */
  const prune = useCallback((open: PullRequest[]) => {
    setStore((s) => {
      const byId = new Map(open.map((p) => [p.id, p]))
      const n: Store = {}
      for (const [id, e] of Object.entries(s)) { const p = byId.get(id); if (p && active(e, p)) n[id] = e }
      if (Object.keys(n).length !== Object.keys(s).length) write(n)
      return Object.keys(n).length !== Object.keys(s).length ? n : s
    })
  }, [])

  return { isHidden, modeOf, hide, unhide, prune }
}
