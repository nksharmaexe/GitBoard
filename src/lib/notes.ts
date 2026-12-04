import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Notes and to-dos. Saved in this browser only (ghqv_notes, ghqv_todos): never synced and never
 * sent anywhere. Signing out keeps them; "Remove all data" on the Privacy page deletes them.
 */

export interface Todo { id: string; text: string; done: boolean; created: number; doneAt?: number; due?: string /* yyyy-mm-dd */ }
export interface Note { id: string; body: string; pinned?: boolean; created: number; updated: number }

export const TODOS_KEY = "ghqv_todos"
export const NOTES_KEY = "ghqv_notes"
const CHANGED = "ghqv-store" // same-tab updates; the "storage" event only reaches other tabs

export const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)

const isStr = (v: unknown): v is string => typeof v === "string"
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Keep only well-formed entries, so a damaged value can't break the page. */
function clean<T>(key: string, v: unknown): T[] {
  if (!Array.isArray(v)) return []
  if (key === TODOS_KEY) {
    return v.filter((t) => t && isStr(t.id) && isStr(t.text) && typeof t.done === "boolean" && isNum(t.created))
      .map((t) => ({ id: t.id, text: t.text, done: t.done, created: t.created, ...(isNum(t.doneAt) && { doneAt: t.doneAt }), ...(isStr(t.due) && DATE_RE.test(t.due) && { due: t.due }) })) as T[]
  }
  return v.filter((n) => n && isStr(n.id) && isStr(n.body) && isNum(n.created) && isNum(n.updated))
    .map((n) => ({ id: n.id, body: n.body, created: n.created, updated: n.updated, ...(n.pinned === true && { pinned: true }) })) as T[]
}

function readRaw(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function parse<T>(key: string, raw: string | null): T[] {
  if (!raw) return []
  try { return clean<T>(key, JSON.parse(raw)) } catch { return [] }
}

/** A list kept in localStorage and in sync across every component and tab that uses the same key. */
export function useStoredList<T>(key: string) {
  const [list, setList] = useState<T[]>(() => parse<T>(key, readRaw(key)))
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    const reload = () => setList((cur) => {
      const raw = readRaw(key)
      return raw === (cur.length ? JSON.stringify(cur) : null) ? cur : parse<T>(key, raw)
    })
    const onStorage = (e: StorageEvent) => { if (e.key === key || e.key === null) reload() }
    const onLocal = (e: Event) => { if ((e as CustomEvent).detail === key) reload() }
    window.addEventListener("storage", onStorage)
    window.addEventListener(CHANGED, onLocal)
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener(CHANGED, onLocal) }
  }, [key])

  const latest = useRef(list)
  latest.current = list
  const update = useCallback((fn: (cur: T[]) => T[]) => {
    const next = fn(latest.current)
    latest.current = next
    setList(next)
    try {
      if (next.length) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key)
      setSaveFailed(false)
    } catch { setSaveFailed(true) } // storage full or blocked: keep it on screen, warn the user
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: key }))
  }, [key])

  return [list, update, saveFailed] as const
}

/* ---------- dates (local time, yyyy-mm-dd) ---------- */
export function isoDay(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function addDays(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d) }

export type DueState = "overdue" | "today" | "soon" | "later"
export function dueState(due: string): DueState {
  const today = isoDay()
  if (due < today) return "overdue"
  if (due === today) return "today"
  return due <= addDays(1) ? "soon" : "later"
}

/** To-dos that are due today or overdue: shown as the tab's badge. */
export function useDueCount() {
  const [todos] = useStoredList<Todo>(TODOS_KEY)
  return todos.filter((t) => !t.done && t.due && t.due <= isoDay()).length
}

/* ---------- notes ---------- */
export function noteTitle(body: string) {
  const line = body.split("\n").find((l) => l.trim())
  return line ? line.replace(/^\s*(#+|[-*>]|\d+\.)\s*/, "").trim().slice(0, 80) || "Untitled" : "Untitled"
}
export function noteSnippet(body: string) {
  const lines = body.split("\n").filter((l) => l.trim())
  return lines.slice(1).map((l) => l.replace(/^\s*(#+|[-*+>]|\d+\.)\s*(\[[ xX]\]\s*)?/, "")).join(" · ").replace(/[*_`]/g, "").trim().slice(0, 120)
}

/** Everything as one Markdown file, for a backup you keep. */
export function exportMarkdown(todos: Todo[], notes: Note[]) {
  const out = [`# GitBoard notes & to-do`, ``, `Exported ${new Date().toLocaleString()}`, ``, `## To-do`, ``]
  const active = todos.filter((t) => !t.done), done = todos.filter((t) => t.done)
  if (!todos.length) out.push("_Nothing here._")
  for (const t of [...active, ...done]) out.push(`- [${t.done ? "x" : " "}] ${t.text}${t.due ? ` (due ${t.due})` : ""}`)
  out.push("", "## Notes", "")
  if (!notes.length) out.push("_No notes._")
  for (const n of notes) out.push("---", "", n.body.trim(), "")
  return out.join("\n")
}

export function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
