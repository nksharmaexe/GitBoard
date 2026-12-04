import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Copy, Search, TriangleAlert, X } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/* ---------- the commands ---------- */
// "want" is the task in plain words, so you can find a command without knowing its name.
// <angle-bracket> parts are placeholders you replace.
interface Cmd { want: string; cmd: string; why: string; eg?: string; risky?: string; tags?: string }
interface Group { id: string; label: string; cmds: Cmd[] }

const GROUPS: Group[] = [
  {
    id: "daily", label: "Everyday", cmds: [
      { want: "See what changed", cmd: "git status", why: "Shows changed, staged and new files, and which branch you are on. Run it whenever you are unsure." },
      { want: "Stage files for the next commit", cmd: "git add <file>", why: "Adds a file's changes to the next commit. Use a dot to stage everything in this folder.", eg: "git add .", tags: "stage" },
      { want: "Save a commit", cmd: "git commit -m \"<message>\"", why: "Records the staged changes with a message describing them.", tags: "save" },
      { want: "Stage tracked files and commit in one go", cmd: "git commit -am \"<message>\"", why: "Stages every file Git already knows about, then commits. New files still need git add." },
      { want: "Send my commits to GitHub", cmd: "git push", why: "Uploads your branch's new commits. The first push of a new branch needs -u, shown below.", tags: "upload" },
      { want: "Push a new branch for the first time", cmd: "git push -u origin <branch>", why: "Creates the branch on GitHub and links it, so later a plain git push is enough." },
      { want: "Get the latest changes", cmd: "git pull", why: "Downloads new commits from GitHub and merges them into your current branch.", tags: "download update" },
      { want: "See exactly what I changed", cmd: "git diff", why: "Shows line by line changes that are not staged yet. Add --staged to see what is staged.", eg: "git diff --staged" },
    ],
  },
  {
    id: "branch", label: "Branches", cmds: [
      { want: "List branches", cmd: "git branch", why: "Shows local branches; the current one is starred. Add -a to include GitHub's branches.", eg: "git branch -a" },
      { want: "Create a branch and switch to it", cmd: "git switch -c <branch>", why: "Starts a new branch from where you are now and moves onto it.", tags: "new checkout -b" },
      { want: "Switch to another branch", cmd: "git switch <branch>", why: "Moves you onto an existing branch. Older guides write this as git checkout <branch>.", tags: "checkout change" },
      { want: "Go back to the branch I was just on", cmd: "git switch -", why: "Like the back button for branches." },
      { want: "Rename the current branch", cmd: "git branch -m <new-name>", why: "Renames the branch you are on. Push it again afterwards if it was on GitHub.", tags: "move" },
      { want: "Delete a branch I'm done with", cmd: "git branch -d <branch>", why: "Deletes a local branch, but only if it was merged. -D forces it.", tags: "remove" },
      { want: "Delete a branch on GitHub", cmd: "git push origin --delete <branch>", why: "Removes the branch from GitHub. Your local copy stays.", tags: "remove remote" },
      { want: "Bring another branch's changes into mine", cmd: "git merge <branch>", why: "Combines that branch into your current one, keeping both histories. Usually you merge main into your feature branch.", eg: "git merge main" },
    ],
  },
  {
    id: "pick", label: "Cherry-pick & rebase", cmds: [
      { want: "Copy one commit from another branch", cmd: "git cherry-pick <commit>", why: "Takes the changes of a single commit and applies them as a new commit on your branch. Find the commit ID with git log.", eg: "git cherry-pick 4c1f9c8", tags: "copy pick" },
      { want: "Copy several commits at once", cmd: "git cherry-pick <first>^..<last>", why: "Cherry-picks a range of commits, oldest first. The ^ includes the first one." },
      { want: "Cherry-pick hit a conflict", cmd: "git cherry-pick --continue", why: "Fix the conflicted files, git add them, then continue. Or give up with git cherry-pick --abort.", eg: "git cherry-pick --abort" },
      { want: "Put my branch on top of the latest main", cmd: "git rebase main", why: "Replays your commits after main's newest commit, for a straight history. Then push with --force-with-lease.", risky: "Rewrites your branch's commits. Avoid on branches other people also push to." },
      { want: "Squash, reorder or reword my last commits", cmd: "git rebase -i HEAD~<n>", why: "Opens a list of your last n commits; change pick to squash, reword or drop.", eg: "git rebase -i HEAD~3", risky: "Rewrites history. Only for commits you haven't shared, or push with --force-with-lease." },
      { want: "Rebase went wrong, get me out", cmd: "git rebase --abort", why: "Stops the rebase and puts the branch back exactly as it was." },
    ],
  },
  {
    id: "undo", label: "Undo & fix", cmds: [
      { want: "Fix my last commit's message", cmd: "git commit --amend -m \"<message>\"", why: "Replaces the last commit's message. Stage a file first to add it to that commit too.", risky: "If already pushed, you'll need git push --force-with-lease." },
      { want: "Add a forgotten file to the last commit", cmd: "git commit --amend --no-edit", why: "git add the file first; this folds it into the last commit and keeps the message." },
      { want: "Unstage a file", cmd: "git restore --staged <file>", why: "Takes the file out of the next commit. Your edits stay." },
      { want: "Throw away my changes to a file", cmd: "git restore <file>", why: "Puts the file back to how it was at the last commit.", risky: "Your unsaved edits to that file are gone for good.", tags: "discard" },
      { want: "Undo the last commit but keep the changes", cmd: "git reset --soft HEAD~1", why: "Removes the commit; its changes stay staged so you can redo it.", tags: "uncommit" },
      { want: "Delete the last commit completely", cmd: "git reset --hard HEAD~1", why: "Removes the commit and its changes.", risky: "Destroys work. If you regret it, git reflog can usually find the commit again." },
      { want: "Undo a commit that's already pushed", cmd: "git revert <commit>", why: "Adds a new commit that reverses an old one. Safe for shared branches because history isn't rewritten." },
      { want: "Find a commit I 'lost'", cmd: "git reflog", why: "Lists everywhere HEAD has been, including commits removed by reset or rebase. Get one back with git reset --hard <id> or cherry-pick it.", tags: "recover lost" },
      { want: "Delete new files Git isn't tracking", cmd: "git clean -n", why: "-n only lists what would go. Run git clean -fd to actually delete them.", eg: "git clean -fd", risky: "Deleted untracked files can't be recovered by Git." },
      { want: "Push after rewriting history", cmd: "git push --force-with-lease", why: "Overwrites your branch on GitHub after an amend or rebase, but refuses if someone else pushed in the meantime.", risky: "Never on main or a shared branch. Safer than plain --force." },
    ],
  },
  {
    id: "stash", label: "Stash", cmds: [
      { want: "Put my changes aside for a moment", cmd: "git stash", why: "Saves your uncommitted changes and gives you a clean working folder, e.g. to switch branch.", tags: "save temporary" },
      { want: "Stash with a name, including new files", cmd: "git stash push -u -m \"<note>\"", why: "-u also stashes untracked files; the note helps you find it later." },
      { want: "Bring my stashed changes back", cmd: "git stash pop", why: "Re-applies the newest stash and removes it from the list.", tags: "restore" },
      { want: "See my stashes", cmd: "git stash list", why: "Lists saved stashes. Apply a specific one with git stash apply stash@{n}.", eg: "git stash apply stash@{1}" },
      { want: "Throw a stash away", cmd: "git stash drop stash@{<n>}", why: "Deletes one stash.", risky: "The stashed changes are gone." },
    ],
  },
  {
    id: "history", label: "History", cmds: [
      { want: "See recent commits, compactly", cmd: "git log --oneline --graph -20", why: "One line per commit with branch lines, last 20 commits.", tags: "history commits" },
      { want: "See what a commit changed", cmd: "git show <commit>", why: "Shows the commit message and its full diff." },
      { want: "Who changed this line?", cmd: "git blame <file>", why: "Shows the commit and author of every line in a file." },
      { want: "Find commits that mention a word", cmd: "git log --grep=\"<word>\"", why: "Searches commit messages. Use -S\"<code>\" to find commits that added or removed some code.", eg: "git log -S\"fetchConflicts\"" },
      { want: "Commits on my branch that main doesn't have", cmd: "git log main..HEAD --oneline", why: "Exactly the commits your pull request will contain." },
      { want: "Find which commit broke something", cmd: "git bisect start", why: "Binary-searches history: mark commits git bisect good / bad until Git names the culprit. Finish with git bisect reset." },
    ],
  },
  {
    id: "remote", label: "GitHub & remotes", cmds: [
      { want: "Download a repository", cmd: "git clone <url>", why: "Copies a GitHub repository to your computer.", tags: "download" },
      { want: "Check for updates without merging", cmd: "git fetch", why: "Downloads new commits and branches but changes none of your files. Safe any time." },
      { want: "Clean up branches deleted on GitHub", cmd: "git fetch --prune", why: "Removes your local references to branches that no longer exist on GitHub." },
      { want: "See which GitHub repo I'm linked to", cmd: "git remote -v", why: "Lists remotes and their URLs; origin is usually your GitHub repo." },
      { want: "Pull with a straight history", cmd: "git pull --rebase", why: "Puts your local commits after the downloaded ones instead of making a merge commit." },
      { want: "Get my fork up to date", cmd: "git fetch upstream && git merge upstream/main", why: "Brings the original project's main into yours. Add it once with git remote add upstream <url>." },
    ],
  },
  {
    id: "setup", label: "Setup", cmds: [
      { want: "Set my name and email for commits", cmd: "git config --global user.name \"<name>\"", why: "Sets the name on your commits. Do the same with user.email." },
      { want: "Start a new repository", cmd: "git init", why: "Turns the current folder into a Git repository." },
      { want: "Ignore files", cmd: "echo \"<pattern>\" >> .gitignore", why: "Git stops tracking files that match, e.g. node_modules/ or .env.", eg: "echo \".env\" >> .gitignore" },
      { want: "Stop tracking a file but keep it", cmd: "git rm --cached <file>", why: "Removes it from Git (for example a committed .env) while keeping it on disk. Add it to .gitignore too." },
      { want: "Make a shortcut for a command", cmd: "git config --global alias.<name> \"<command>\"", why: "Creates your own short command.", eg: "git config --global alias.lg \"log --oneline --graph -20\"" },
    ],
  },
]

const ALL = GROUPS.flatMap((g) => g.cmds.map((c) => ({ ...c, group: g.id, groupLabel: g.label })))

/* ---------- pieces ---------- */
/** Placeholders like <branch> get their own colour so you know what to replace. */
function CmdText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(<[^>]+>)/).map((part, i) =>
        part.startsWith("<") && part.endsWith(">")
          ? <span key={i} className="rounded bg-amber-500/15 px-0.5 text-amber-700 dark:text-amber-300">{part}</span>
          : <span key={i}>{part}</span>,
      )}
    </>
  )
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200) } catch { /* clipboard blocked */ }
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 shrink-0" onClick={copy} aria-label={`Copy ${text}`}>
          {done ? <Check className="text-[var(--pr-open)]" /> : <Copy />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{done ? "Copied" : "Copy"}</TooltipContent>
    </Tooltip>
  )
}

function CmdLine({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-1 rounded-md border bg-muted/50 py-0.5 pr-0.5 pl-3 font-mono text-[13px]">
      <code className="min-w-0 flex-1 overflow-x-auto py-1 whitespace-pre"><CmdText text={text} /></code>
      <CopyButton text={text} />
    </div>
  )
}

function CmdCard({ c }: { c: Cmd }) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="space-y-2.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-medium">{c.want}</h3>
          {c.risky && <Badge variant="outline" className="shrink-0 gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300"><TriangleAlert className="size-3" />Careful</Badge>}
        </div>
        <CmdLine text={c.cmd} />
        <p className="text-sm leading-relaxed text-muted-foreground">{c.why}</p>
        {c.eg && <div className="space-y-1"><div className="text-xs text-muted-foreground">Example</div><CmdLine text={c.eg} /></div>}
        {c.risky && <p className="flex gap-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300"><TriangleAlert className="mt-0.5 size-3 shrink-0" />{c.risky}</p>}
      </CardContent>
    </Card>
  )
}

/* ---------- the tab ---------- */
export function GitCommands() {
  const [q, setQ] = useState("")
  const [group, setGroup] = useState("all")

  // "/" jumps to the search box
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      e.preventDefault(); searchRef.current?.focus()
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [])

  // every word must appear somewhere in the category, task, command, explanation or tags
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return ALL.filter((c) => {
      if (group !== "all" && c.group !== group) return false
      const hay = `${c.groupLabel} ${c.want} ${c.cmd} ${c.why} ${c.eg ?? ""} ${c.tags ?? ""}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [q, group])

  const groupsShown = GROUPS.map((g) => ({ ...g, cmds: shown.filter((c) => c.group === g.id) })).filter((g) => g.cmds.length)
  const count = (id: string) => (id === "all" ? ALL.length : ALL.filter((c) => c.group === id).length)

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="hidden text-lg font-semibold md:block">Git commands</h2>
        <p className="text-sm text-muted-foreground">
          Search by what you want to do, like <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setQ("undo")}>undo</button>,{" "}
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setQ("copy commit")}>copy commit</button> or{" "}
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setQ("branch")}>branch</button>.
          Replace the <span className="rounded bg-amber-500/15 px-0.5 font-mono text-amber-700 dark:text-amber-300">&lt;highlighted&gt;</span> parts with your own values.
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ("") }}
          placeholder="What do you want to do?  e.g. undo last commit" className="h-10 pr-16 pl-9" aria-label="Search Git commands" />
        {q
          ? <Button variant="ghost" size="icon" className="absolute top-1/2 right-1 size-8 -translate-y-1/2" onClick={() => setQ("")} aria-label="Clear search"><X /></Button>
          : <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-xs text-muted-foreground sm:block">/</kbd>}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[{ id: "all", label: "All" }, ...GROUPS].map((g) => (
          <button key={g.id} type="button" onClick={() => setGroup(g.id)}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              group === g.id ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>
            {g.label}<span className={cn("text-xs", group === g.id ? "opacity-70" : "text-muted-foreground")}>{count(g.id)}</span>
          </button>
        ))}
      </div>

      {groupsShown.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Nothing matches “{q}”. Try fewer or simpler words.
          <div><Button variant="link" onClick={() => { setQ(""); setGroup("all") }}>Show all commands</Button></div>
        </div>
      ) : (
        groupsShown.map((g) => (
          <section key={g.id} className="space-y-3">
            <h3 className="text-sm font-medium text-muted-foreground">{g.label}</h3>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {g.cmds.map((c) => <CmdCard key={c.cmd + c.want} c={c} />)}
            </div>
          </section>
        ))
      )}
    </div>
  )
}
