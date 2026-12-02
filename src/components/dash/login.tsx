import { useState } from "react"
import { LayoutDashboard, KeyRound, Loader2, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Separator } from "@/components/ui/separator"

export function Login({ onSubmit, error, busy }: { onSubmit: (token: string, remember: boolean) => void; error: string | null; busy: boolean }) {
  const [token, setToken] = useState("")
  const [remember, setRemember] = useState(true)
  const submit = () => token.trim() && onSubmit(token.trim().replace(/^(token|bearer)\s+/i, ""), remember)

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LayoutDashboard className="size-5" />
          </div>
          <CardTitle className="text-xl">GitHub Quick View</CardTitle>
          <CardDescription>Your PRs, reviews, issues, notifications and repos on one screen.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="token">Personal access token</Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="token"
                type="password"
                autoComplete="off"
                autoFocus
                placeholder="ghp_… or github_pat_…"
                className="pl-8"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="remember" checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
            <Label htmlFor="remember" className="font-normal">Remember on this computer</Label>
          </div>
          {error && (
            <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
          )}
          <Button className="w-full" onClick={submit} disabled={busy || !token.trim()}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? "Connecting to GitHub…" : "Load my dashboard"}
          </Button>
        </CardContent>
        <Separator />
        <CardFooter className="flex-col items-start gap-3 text-xs text-muted-foreground">
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            The token stays in this browser and is only sent to api.github.com.
          </p>
          <details className="w-full">
            <summary className="cursor-pointer font-medium text-foreground">How do I create a token?</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>GitHub → Settings → Developer settings → Personal access tokens → <b>Tokens (classic)</b></li>
              <li>Tick <code>repo</code> and <code>notifications</code>, plus <code>read:org</code> for org repos</li>
              <li>Fine‑grained tokens work too, but GitHub doesn’t let them read notifications</li>
            </ol>
          </details>
        </CardFooter>
      </Card>
    </div>
  )
}
