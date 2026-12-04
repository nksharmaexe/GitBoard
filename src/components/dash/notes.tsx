import { useEffect, useMemo, useRef, useState } from "react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  CalendarDays, Check, ChevronLeft, Download, Eye, NotebookPen, PencilLine, Pin, PinOff, Plus, Search, SquareCheckBig, Trash2, TriangleAlert, Undo2, X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { ago } from "@/lib/github"
import {
  addDays, download, dueState, exportMarkdown, isoDay, newId, noteSnippet, noteTitle, NOTES_KEY, TODOS_KEY, useStoredList, type Note, type Todo,
} from "@/lib/notes"
import { CommentImage } from "./feedback"

/* ---------- small pieces ---------- */
function IconButton({ label, onClick, children, className }: { label: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className={cn("size-7", className)} onClick={onClick} aria-label={label}>{children}</Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** "Deleted … · Undo" for a few seconds after removing something. */
function UndoBar({ text, onUndo, onClose }: { text: string; onUndo: () => void; onClose: () => void }) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => { const t = setTimeout(() => close.current(), 6000); return () => clearTimeout(t) }, [text])
  return (
    <div role="status" className="flex items-center gap-2 rounded-md border bg-muted/60 px-3 py-1.5 text-sm">
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{text}</span>
      <Button variant="ghost" size="sm" className="h-7" onClick={onUndo}><Undo2 />Undo</Button>
    </div>
  )
}

/** Turns http(s) links in plain text into links. */
function Linkify({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>"']+)/).map((part, i) =>
        /^https?:\/\//.test(part)
          ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-[var(--series-1)] underline underline-offset-2" onClick={(e) => e.stopPropagation()}>{part.replace(/^https?:\/\/(www\.)?/, "")}</a>
          : <span key={i}>{part}</span>,
      )}
    </>
  )
}

const dueLabel = (due: string) => {
  const s = dueState(due)
  if (s === "today") return "Today"
  if (due === addDays(1)) return "Tomorrow"
  const d = new Date(due + "T00:00")
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })
}

function DueBadge({ due, done }: { due: string; done: boolean }) {
  const s = dueState(due)
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px text-[11px]",
      done ? "text-muted-foreground"
        : s === "overdue" ? "border-[color:var(--pr-closed)]/40 text-[var(--pr-closed)]"
          : s === "today" ? "border-amber-500/40 text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
      <CalendarDays className="size-3" />{!done && s === "overdue" ? `Overdue · ${dueLabel(due)}` : dueLabel(due)}
    </span>
  )
}

/** A small date picker: quick Today / Tomorrow, or any date. */
function DuePicker({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="flex items-center gap-1">
      {([["Today", 0], ["Tomorrow", 1]] as const).map(([l, n]) => (
        <button key={l} type="button" onClick={() => onChange(value === addDays(n) ? undefined : addDays(n))}
          className={cn("h-7 rounded-full border px-2.5 text-xs transition-colors", value === addDays(n) ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>
          {l}
        </button>
      ))}
      <label className={cn("relative inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors",
        value && value !== addDays(0) && value !== addDays(1) ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>
        <CalendarDays className="size-3" />
        {value && value !== addDays(0) && value !== addDays(1) ? dueLabel(value) : "Pick date"}
        <input ref={ref} type="date" value={value ?? ""} min={isoDay()} onChange={(e) => onChange(e.target.value || undefined)}
          onClick={() => ref.current?.showPicker?.()} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Due date" />
      </label>
      {value && <IconButton label="No due date" onClick={() => onChange(undefined)} className="size-6"><X className="size-3" /></IconButton>}
    </div>
  )
}

/* ---------- to-do ---------- */
function TodoItem({ t, onToggle, onEdit, onDue, onDelete }: {
  t: Todo; onToggle: () => void; onEdit: (text: string) => void; onDue: (due: string | undefined) => void; onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(t.text)
  const [due, setDue] = useState(t.due)
  const save = () => { const v = draft.trim(); if (v && v !== t.text) onEdit(v); if (due !== t.due) onDue(due); setEditing(false) }

  if (editing) {
    return (
      <li className="space-y-2 rounded-md border bg-muted/30 p-2">
        <Input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} className="h-8"
          onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setDraft(t.text); setDue(t.due); setEditing(false) } }} aria-label="Edit task" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DuePicker value={due} onChange={setDue} />
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="h-7" onClick={() => { setDraft(t.text); setDue(t.due); setEditing(false) }}>Cancel</Button>
            <Button size="sm" className="h-7" onClick={save}><Check />Save</Button>
          </div>
        </div>
      </li>
    )
  }
  return (
    <li className="group flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/50">
      <Checkbox checked={t.done} onCheckedChange={onToggle} className="mt-0.5" aria-label={t.done ? `Mark “${t.text}” as not done` : `Mark “${t.text}” as done`} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className={cn("text-sm leading-snug break-words", t.done && "text-muted-foreground line-through")}><Linkify text={t.text} /></p>
        {(t.due || t.done) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            {t.due && <DueBadge due={t.due} done={t.done} />}
            {t.done && t.doneAt && <span>done {ago(new Date(t.doneAt).toISOString())}</span>}
          </div>
        )}
      </div>
      <div className="flex shrink-0 gap-0.5 transition-opacity focus-within:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        {!t.done && <IconButton label="Edit" onClick={() => { setDraft(t.text); setDue(t.due); setEditing(true) }}><PencilLine /></IconButton>}
        <IconButton label="Delete" onClick={onDelete}><Trash2 /></IconButton>
      </div>
    </li>
  )
}

function TodoPanel({ todos, update }: { todos: Todo[]; update: (fn: (cur: Todo[]) => Todo[]) => void }) {
  const [text, setText] = useState("")
  const [due, setDue] = useState<string | undefined>()
  const [view, setView] = useState<"active" | "done">("active")
  const [undo, setUndo] = useState<{ items: Todo[]; label: string } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const active = useMemo(() => {
    const a = todos.filter((t) => !t.done)
    // dated tasks first (soonest first), then the rest in the order you added them
    return [...a.filter((t) => t.due).sort((x, y) => x.due!.localeCompare(y.due!) || x.created - y.created), ...a.filter((t) => !t.due).sort((x, y) => x.created - y.created)]
  }, [todos])
  const done = useMemo(() => todos.filter((t) => t.done).sort((x, y) => (y.doneAt ?? 0) - (x.doneAt ?? 0)), [todos])
  const dueNow = active.filter((t) => t.due && t.due <= isoDay()).length

  const add = () => {
    const v = text.trim()
    if (!v) return
    update((cur) => [...cur, { id: newId(), text: v.slice(0, 500), done: false, created: Date.now(), ...(due && { due }) }])
    setText(""); setDue(undefined); setView("active")
    inputRef.current?.focus()
  }
  const patch = (id: string, p: Partial<Todo>) => update((cur) => cur.map((t) => (t.id === id ? { ...t, ...p } : t)))
  const toggle = (t: Todo) => patch(t.id, t.done ? { done: false, doneAt: undefined } : { done: true, doneAt: Date.now() })
  const remove = (items: Todo[], label: string) => {
    const ids = new Set(items.map((t) => t.id))
    update((cur) => cur.filter((t) => !ids.has(t.id)))
    setUndo({ items, label })
  }
  const restore = () => { if (undo) update((cur) => [...cur, ...undo.items.filter((u) => !cur.some((t) => t.id === u.id))]); setUndo(null) }

  const shown = view === "active" ? active : done
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><SquareCheckBig className="size-4 text-muted-foreground" />To-do</CardTitle>
        <CardDescription>
          {active.length ? `${active.length} to do` : "All done"}{dueNow ? ` · ${dueNow} due today or overdue` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={(e) => { e.preventDefault(); add() }} className="space-y-2">
          <div className="flex gap-2">
            <Input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task…  e.g. Reply to Priya’s review"
              className="h-9" aria-label="New task" maxLength={500} />
            <Button type="submit" size="sm" className="h-9" disabled={!text.trim()}><Plus />Add</Button>
          </div>
          {text.trim() && <DuePicker value={due} onChange={(d) => { setDue(d); inputRef.current?.focus() }} />}
        </form>

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md border p-0.5 text-sm" role="tablist">
            {([["active", "To do", active.length], ["done", "Done", done.length]] as const).map(([v, l, n]) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setView(v); setConfirmClear(false) }}
                className={cn("inline-flex h-7 items-center gap-1.5 rounded px-2.5 transition-colors", view === v ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
                {l}<span className="text-xs text-muted-foreground">{n}</span>
              </button>
            ))}
          </div>
          {view === "done" && done.length > 0 && (
            confirmClear
              ? <div className="flex gap-1">
                  <Button variant="ghost" size="sm" className="h-7" onClick={() => setConfirmClear(false)}>Cancel</Button>
                  <Button variant="destructive" size="sm" className="h-7" onClick={() => { remove(done, `Cleared ${done.length} done ${done.length === 1 ? "task" : "tasks"}`); setConfirmClear(false) }}>Clear {done.length}</Button>
                </div>
              : <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => setConfirmClear(true)}><Trash2 />Clear done</Button>
          )}
        </div>

        {undo && <UndoBar text={undo.label} onUndo={restore} onClose={() => setUndo(null)} />}

        {shown.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {view === "active" ? (todos.length ? "Nothing left to do. Nice." : "No tasks yet. Add one above.") : "Nothing finished yet."}
          </div>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {shown.map((t) => (
              <TodoItem key={t.id} t={t} onToggle={() => toggle(t)} onEdit={(v) => patch(t.id, { text: v })} onDue={(d) => patch(t.id, { due: d })}
                onDelete={() => remove([t], `Deleted “${t.text}”`)} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/* ---------- notes ---------- */
function NotePreview({ body }: { body: string }) {
  if (!body.trim()) return <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>
  return (
    <div className="md text-sm">
      <Markdown remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" />, // eslint-disable-line @typescript-eslint/no-unused-vars
          img: ({ src, alt }) => <CommentImage src={typeof src === "string" ? src : undefined} alt={alt} />,
          pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-md border bg-muted/30 px-3 py-2 font-mono text-xs leading-5">{children}</pre>,
          code: ({ className, children }) => className ? <code className={className}>{children}</code> : <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{children}</code>,
        }}>
        {body}
      </Markdown>
    </div>
  )
}

function NotesPanel({ notes, update }: { notes: Note[]; update: (fn: (cur: Note[]) => Note[]) => void }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [q, setQ] = useState("")
  const [mode, setMode] = useState<"write" | "preview">("write")
  const [undo, setUndo] = useState<Note | null>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)

  const sorted = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return notes
      .filter((n) => words.every((w) => n.body.toLowerCase().includes(w)))
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updated - a.updated)
  }, [notes, q])
  const note = notes.find((n) => n.id === selected) ?? null

  // a note left empty is removed when you move away from it
  const leave = () => { if (note && !note.body.trim()) update((cur) => cur.filter((n) => n.id !== note.id)) }
  const open = (id: string | null) => { if (id !== selected) leave(); setSelected(id); setMode("write") }
  const create = () => {
    leave()
    const n: Note = { id: newId(), body: "", created: Date.now(), updated: Date.now() }
    update((cur) => [...cur, n])
    setSelected(n.id); setMode("write"); setQ("")
    focusNext.current = true
  }
  const focusNext = useRef(false)
  useEffect(() => { if (focusNext.current && areaRef.current) { focusNext.current = false; areaRef.current.focus() } }, [selected, notes])
  const edit = (body: string) => { if (note) update((cur) => cur.map((n) => (n.id === note.id ? { ...n, body: body.slice(0, 100_000), updated: Date.now() } : n))) }
  const togglePin = () => { if (note) update((cur) => cur.map((n) => (n.id === note.id ? { ...n, pinned: !n.pinned || undefined } : n))) }
  const remove = () => {
    if (!note) return
    update((cur) => cur.filter((n) => n.id !== note.id))
    if (note.body.trim()) setUndo(note)
    setSelected(null)
  }
  const restore = () => { if (undo) { const u = undo; update((cur) => (cur.some((n) => n.id === u.id) ? cur : [...cur, u])); setSelected(u.id) } setUndo(null) }

  // the textarea grows with its text
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.max(el.scrollHeight, 320)}px`
  }, [note?.body, mode, selected])

  const list = (
    <div className={cn("space-y-2", note && "hidden md:block")}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ("") }}
          placeholder="Search notes" className="h-8 pl-8 text-sm" aria-label="Search notes" />
      </div>
      {sorted.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-muted-foreground">{q ? `No notes match “${q}”.` : "No notes yet."}</p>
      ) : (
        <ul className="space-y-1">
          {sorted.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => open(n.id)}
                className={cn("w-full rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  n.id === selected ? "border-foreground/30 bg-muted" : "border-transparent hover:bg-muted/60")}>
                <div className="flex items-center gap-1.5">
                  {n.pinned && <Pin className="size-3 shrink-0 text-muted-foreground" />}
                  <span className="truncate text-sm font-medium">{noteTitle(n.body)}</span>
                </div>
                <div className="mt-0.5 flex gap-1.5 text-xs text-muted-foreground">
                  <span className="shrink-0">{ago(new Date(n.updated).toISOString()) || "just now"}</span>
                  {noteSnippet(n.body) && <span className="truncate">· {noteSnippet(n.body)}</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  const editor = note ? (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="-ml-2 h-7 md:hidden" onClick={() => open(null)}><ChevronLeft />Notes</Button>
        <div className="inline-flex rounded-md border p-0.5 text-sm">
          {([["write", "Write", PencilLine], ["preview", "Preview", Eye]] as const).map(([v, l, I]) => (
            <button key={v} type="button" onClick={() => setMode(v)} aria-pressed={mode === v}
              className={cn("inline-flex h-6 items-center gap-1 rounded px-2 text-xs transition-colors", mode === v ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
              <I className="size-3" />{l}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-0.5">
          <IconButton label={note.pinned ? "Unpin" : "Pin to top"} onClick={togglePin}>{note.pinned ? <PinOff /> : <Pin />}</IconButton>
          <IconButton label="Download as Markdown" onClick={() => download(`${noteTitle(note.body).replace(/[^\w -]+/g, "").trim().slice(0, 60) || "note"}.md`, note.body)}><Download /></IconButton>
          <IconButton label="Delete note" onClick={remove}><Trash2 /></IconButton>
        </div>
      </div>
      {mode === "write" ? (
        <textarea ref={areaRef} value={note.body} onChange={(e) => edit(e.target.value)} spellCheck
          onKeyDown={(e) => { if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur() }}
          placeholder={"# Title\n\nWrite anything. Markdown works: **bold**, - lists, - [ ] checkboxes, `code`."}
          className="block min-h-80 w-full resize-none rounded-md border bg-transparent px-3 py-2 text-sm leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label="Note" />
      ) : (
        <div className="min-h-80 rounded-md border px-3 py-2"><NotePreview body={note.body} /></div>
      )}
      <p className="text-xs text-muted-foreground">Saved in this browser · edited {ago(new Date(note.updated).toISOString()) || "just now"}</p>
    </div>
  ) : (
    <div className="hidden min-h-80 flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-sm text-muted-foreground md:flex">
      <NotebookPen className="size-6" />
      {notes.length ? "Pick a note, or start a new one." : "Meeting notes, ideas, links to keep…"}
      <Button size="sm" variant="outline" onClick={create}><Plus />New note</Button>
    </div>
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><NotebookPen className="size-4 text-muted-foreground" />Notes</CardTitle>
        <CardDescription>{notes.length ? `${notes.length} ${notes.length === 1 ? "note" : "notes"} · Markdown supported` : "Markdown supported"}</CardDescription>
        <CardAction><Button size="sm" onClick={create}><Plus />New note</Button></CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {undo && <UndoBar text={`Deleted “${noteTitle(undo.body)}”`} onUndo={restore} onClose={() => setUndo(null)} />}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
          {list}
          {editor}
        </div>
      </CardContent>
    </Card>
  )
}

/* ---------- the tab ---------- */
export function NotesTab() {
  const [todos, updateTodos, todoFailed] = useStoredList<Todo>(TODOS_KEY)
  const [notes, updateNotes, noteFailed] = useStoredList<Note>(NOTES_KEY)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="hidden text-lg font-semibold md:block">Notes &amp; to-do</h2>
          <p className="text-sm text-muted-foreground">Saved only in this browser. Not synced and never sent anywhere, so download a copy now and then.</p>
        </div>
        <Button variant="outline" size="sm" disabled={!todos.length && !notes.length}
          onClick={() => download(`gitboard-notes-${isoDay()}.md`, exportMarkdown(todos, notes))}>
          <Download />Download all
        </Button>
      </div>
      {(todoFailed || noteFailed) && (
        <div className="flex items-center gap-2 rounded-md border border-[color:var(--pr-closed)]/40 px-3 py-2 text-sm text-[var(--pr-closed)]">
          <TriangleAlert className="size-4 shrink-0" />
          Couldn’t save the last change: this browser’s storage is full or blocked. Download a copy so you don’t lose it.
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <TodoPanel todos={todos} update={updateTodos} />
        <NotesPanel notes={notes} update={updateNotes} />
      </div>
    </div>
  )
}
