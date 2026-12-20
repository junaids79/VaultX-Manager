"use client"

import { useRef, useState, type FormEvent } from "react"
import { LifeBuoy } from "lucide-react"
import toast from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import PasswordInput from "@/components/password-input"
import { useVault } from "@/context/vault-context"
import { generateRecoveryCode } from "@/lib/crypto"

export default function RecoverySetup({ onClose }: { onClose: () => void }) {
  const { enableRecovery, hasRecovery, busy, conflict } = useVault()
  const [code] = useState(generateRecoveryCode)
  const [error, setError] = useState("")
  const password = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || conflict || !password.current?.value) return
    setError("")
    try {
      if (!await enableRecovery(password.current.value, code)) {
        setError("Check your current master password. This key is still inactive.")
        return
      }
      toast.success("Recovery key activated. Keep it somewhere private.")
      onClose()
    } catch {
      setError("Could not confirm activation. Keep this key and any prior key until you verify the change.")
    }
  }

  return (
    <Card className="mb-8 w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <LifeBuoy className="size-5 text-primary" /> {hasRecovery ? "Replace recovery key" : "Set up recovery key"}
        </CardTitle>
        <CardDescription>
          Save this key outside VaultX. Anyone with it and access to your account can reset your master password.
          {hasRecovery && " Activating it disables your previous recovery key."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="generated-key">New recovery key</Label>
            <textarea
              id="generated-key" value={code} readOnly spellCheck={false} autoComplete="off"
              onFocus={event => event.currentTarget.select()}
              className="block h-28 w-full resize-none rounded-lg border border-primary/30 bg-primary/5 p-3 font-mono text-sm leading-relaxed"
            />
            <p className="text-xs text-muted-foreground">You can only view this key here. It expires when you change your master password.</p>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required disabled={busy} className="mt-1 accent-primary" />
            I saved my recovery key in a safe place.
          </label>
          <div className="space-y-2">
            <Label htmlFor="recovery-password">Current master password</Label>
            <PasswordInput ref={password} id="recovery-password" autoComplete="off" disabled={busy} required />
          </div>
          {error && !conflict && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="w-full" disabled={busy || conflict} type="submit">
            {busy ? "Activating…" : "Activate recovery key"}
          </Button>
          <Button className="w-full" disabled={busy} variant="outline" type="button" onClick={onClose}>Cancel</Button>
        </form>
      </CardContent>
    </Card>
  )
}
