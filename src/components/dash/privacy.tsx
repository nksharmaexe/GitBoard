import { useState } from "react"
import { ArrowLeft, Check, Cloud, Eye, HardDrive, KeyRound, PencilLine, ShieldCheck, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Logo } from "@/components/logo"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export const PRIVACY_UPDATED = "4 December 2026"

/** Removes everything this app keeps in the browser: token, settings, offline cache, service worker. */
export async function clearLocalData() {
  for (const store of [localStorage, sessionStorage]) {
    try { Object.keys(store).filter((k) => k.startsWith("ghqv_")).forEach((k) => store.removeItem(k)) } catch { /* blocked */ }
  }
  try { for (const k of await caches.keys()) if (k.startsWith("ghqv-")) await caches.delete(k) } catch { /* unsupported */ }
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister() } catch { /* unsupported */ }
}

function Section({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Icon className="size-4 text-muted-foreground" />{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground [&_b]:font-medium [&_b]:text-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-foreground">
        {children}
      </CardContent>
    </Card>
  )
}

export function PrivacyPage({ onBack, onCleared }: { onBack: () => void; onCleared: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState(false)
  const clear = async () => {
    if (!confirm) { setConfirm(true); return }
    await clearLocalData()
    setConfirm(false); setDone(true)
    onCleared()
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
          <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}><ArrowLeft />Back</Button>
          <span className="ml-auto inline-flex items-center gap-2 text-sm font-medium">
            <Logo className="size-6" />
            GitBoard
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:px-6">
        <div className="space-y-2 pb-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Privacy</h1>
          <p className="text-sm text-muted-foreground">Last updated {PRIVACY_UPDATED}</p>
        </div>

        <Card className="border-l-4 border-l-[color:var(--status-good)]">
          <CardContent className="flex gap-3 text-sm leading-relaxed">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" style={{ color: "var(--status-good)" }} />
            <div className="space-y-1">
              <p className="font-medium">The short version</p>
              <p className="text-muted-foreground">
                GitBoard runs entirely in your browser. There is no server of ours, no account, no analytics,
                no cookies and no tracking. Your token and your GitHub data go only between your browser and GitHub.
              </p>
            </div>
          </CardContent>
        </Card>

        <Section icon={HardDrive} title="What’s saved on your device">
          <p>Only these items, in this browser’s storage for this site:</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Name</TableHead><TableHead>What it is</TableHead><TableHead>Kept until</TableHead></TableRow>
              </TableHeader>
              <TableBody className="text-foreground">
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv_token</TableCell>
                  <TableCell className="whitespace-normal">Your GitHub token</TableCell>
                  <TableCell className="whitespace-normal">You close the tab. If you ticked “Remember”, until you sign out</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv_theme</TableCell>
                  <TableCell className="whitespace-normal">Light or dark mode</TableCell>
                  <TableCell className="whitespace-normal">You clear it</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv_auto</TableCell>
                  <TableCell className="whitespace-normal">Auto-refresh setting</TableCell>
                  <TableCell className="whitespace-normal">You clear it</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv_hidden</TableCell>
                  <TableCell className="whitespace-normal">IDs of PRs you hid from your lists, and when each hide ends. Only there if you’ve hidden one</TableCell>
                  <TableCell className="whitespace-normal">You unhide it or the hide ends</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv_todos</TableCell>
                  <TableCell className="whitespace-normal">Your to-do list, from the Notes &amp; to-do tab. Only there if you’ve added a task</TableCell>
                  <TableCell className="whitespace-normal">You delete it. Signing out keeps it</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv_notes</TableCell>
                  <TableCell className="whitespace-normal">Your notes, from the Notes &amp; to-do tab. Only there if you’ve written one</TableCell>
                  <TableCell className="whitespace-normal">You delete it. Signing out keeps it</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">ghqv-shell-v2</TableCell>
                  <TableCell className="whitespace-normal">The app’s own files (page, icons), so it opens offline. None of your data</TableCell>
                  <TableCell className="whitespace-normal">You clear it</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <p>
            Everything the app loads from GitHub (PRs, comments, notifications…) is kept <b>in memory only</b> and disappears when you
            reload or close the page. It is never written to disk or to the offline cache.
          </p>
          <p>
            Your notes and to-dos are <b>never sent anywhere</b>, not even to GitHub, and aren’t synced to your other devices.
            Anyone using this browser profile can read them, so don’t keep passwords or tokens in them.
          </p>
        </Section>

        <Section icon={Cloud} title="Who your browser talks to">
          <ul className="list-disc space-y-1.5 pl-5">
            <li><b>api.github.com</b>: all your data comes from here. Your token is sent to it, and only to it, to sign each request.</li>
            <li><b>avatars.githubusercontent.com</b>: profile pictures.</li>
            <li><b>Images inside PR comments</b>, only when they’re hosted by GitHub (<code>github.com</code>, <code>*.githubusercontent.com</code>). An image hosted anywhere else is not loaded; you see a link instead and can open it yourself.</li>
            <li><b>The site hosting this app</b>: only to download the app itself. Like any website it may keep standard server logs (IP address, time). It never sees your token or GitHub data.</li>
          </ul>
          <p>Nothing else. Fonts and code are bundled into the app, so there are no font, analytics or ad services.</p>
        </Section>

        <Section icon={Eye} title="What it reads from GitHub">
          <p>
            Your profile, repositories, pull requests (status, checks, reviews, review comments and diffs), issues, notifications,
            recent activity and contribution calendar. For the merge-conflicts view it also reads branch comparisons and recent commits.
          </p>
          <p>It reads this only to show it to you. What it can see is limited to what your token allows.</p>
        </Section>

        <Section icon={PencilLine} title="What it changes on GitHub">
          <p>Only these, and only when you click the button (or press its shortcut):</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li><b>Mark a notification as read</b>, from the Inbox.</li>
            <li><b>Reply to a review thread</b> on your pull request. The reply is posted under your GitHub account and your teammates see it.</li>
            <li><b>Resolve or unresolve a review thread</b>.</li>
          </ul>
          <p>
            It never approves, merges, pushes, edits code or deletes anything, and it never writes on its own. Every other action opens
            github.com, where you do it yourself.
          </p>
          <p>Your clipboard is written to only when you press a <b>Copy</b> button.</p>
        </Section>

        <Section icon={KeyRound} title="Keeping your token safe">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>The token is stored as plain text in this browser. Anything else running on the same site address can read it, so don’t run untrusted pages on the same host and port.</li>
            <li>Give the token an expiry date and only the scopes you need: <code>repo</code>, <code>notifications</code>, <code>read:org</code>.</li>
            <li><b>Remember on this computer</b> is off by default, so the token is gone when you close the tab. Only tick it on a computer that’s yours.</li>
            <li>Signing out removes the token from this browser, but the token itself keeps working until you <b>revoke it on GitHub</b> (Settings → Developer settings → Personal access tokens).</li>
          </ul>
        </Section>

        <Section icon={Trash2} title="Remove your data">
          <p>This deletes the token, your settings, <b>your notes and to-dos</b>, and the offline copy of the app from this browser. Nothing is stored anywhere else, so download your notes first if you want to keep them.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={confirm ? "destructive" : "outline"} size="sm" onClick={clear} disabled={done}>
              {done ? <><Check />Removed</> : <><Trash2 />{confirm ? "Yes, remove everything" : "Remove all data from this browser"}</>}
            </Button>
            {confirm && <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>Cancel</Button>}
          </div>
          {done && <p>Done. You’re signed out. Remember to revoke the token on GitHub if you no longer need it.</p>}
        </Section>

        <p className="px-1 pt-2 text-xs text-muted-foreground">
          If this page changes, the date at the top changes with it. The source code is the final word on what the app does.
        </p>
      </main>
    </div>
  )
}
