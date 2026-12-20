"use client"

import { useAuth } from "@clerk/nextjs"
import { useRef, useState, type ClipboardEvent, type FormEvent } from "react"
import { ClipboardPaste, ShieldCheck } from "lucide-react"
import { getVaultMetadata } from "@/actions/action"
import { parseLegacyCopy } from "@/lib/vault-data"
import { importLegacyVault, VaultConflict } from "@/lib/vault-session"
import type { VaultData } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import PasswordInput from "@/components/password-input"

export default function LegacyImport({ userId }: { userId: string }) {
  const { userId: activeUserId } = useAuth()
  return activeUserId === userId ? <ImportForm key={userId} userId={userId} /> : null
}

function ImportForm({ userId }: { userId: string }) {
  const pending = useRef<{ data: VaultData; revision: string } | null>(null)
  const master = useRef<HTMLInputElement>(null)
  const confirm = useRef<HTMLInputElement>(null)
  const [counts, setCounts] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)

  async function paste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    if (busy) return
    const text = event.clipboardData.getData("text/plain")
    setBusy(true)
    setError("")
    try {
      const source = await getVaultMetadata(userId, "original")
      const data = parseLegacyCopy(text, source)
      if (!data) {
        setError("This copy is incomplete or doesn’t match the original vault. Copy the full Private metadata from the matching older account.")
        return
      }
      pending.current = { data, revision: source.revision }
      const { passwords, cards } = data
      setCounts(`${passwords.length} password${passwords.length === 1 ? "" : "s"} and ${cards.length} card${cards.length === 1 ? "" : "s"}`)
    } catch {
      setError("Could not check this account. Sign in again and retry.")
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const copy = pending.current
    if (!copy || busy) return
    const password = master.current?.value ?? ""
    if (password.length < 8) return setError("Use at least 8 characters.")
    if (password !== confirm.current?.value) return setError("Passwords do not match.")
    setBusy(true)
    setError("")
    try {
      await importLegacyVault(userId, copy.data, password, copy.revision)
      pending.current = null
      setDone(true)
    } catch (cause) {
      setError(cause instanceof VaultConflict
        ? "The account changed or a recovered vault already exists. Reload to check your vaults."
        : "Could not verify the save. Keep your new password and check for a recovered vault before retrying.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mb-8 w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 rounded-full bg-primary/10 p-3 text-primary">
          {done ? <ShieldCheck /> : <ClipboardPaste />}
        </div>
        <CardTitle>{done ? "Recovered vault verified" : "Import older entries"}</CardTitle>
        <CardDescription>
          {done ? "Unlock your recovered vault with the new password, then set up a recovery key."
            : "Create a separate vault with a new master password. Your original encrypted vault will stay unchanged."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {counts && (
          <div role="status" className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm">
            <strong>{done ? "Saved and verified" : "Ready to import"}</strong>
            <p>{counts}</p>
          </div>
        )}
        {done ? (
          <a className="block rounded-lg bg-primary p-3 text-center text-sm font-medium text-white" href="?vault=recovered">
            Open recovered vault
          </a>
        ) : counts ? (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-muted-foreground">Clear the copied data from your clipboard. Your browser encrypts both entries before saving.</p>
            <div className="space-y-2">
              <Label htmlFor="import-password">New master password</Label>
              <PasswordInput id="import-password" ref={master} required autoComplete="new-password" disabled={busy} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="import-confirm">Confirm master password</Label>
              <PasswordInput id="import-confirm" ref={confirm} required autoComplete="new-password" disabled={busy} />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Encrypting and verifying…" : "Create recovered vault"}
            </Button>
          </form>
        ) : (
          <div className="space-y-3 text-sm">
            <p>In the original Clerk account, open <strong>Metadata → Private → Edit</strong>. Copy the entire JSON object, then cancel without saving.</p>
            <Label htmlFor="legacy-copy" className="block">Private metadata</Label>
            <Input id="legacy-copy" type="password" autoComplete="off" spellCheck={false}
              placeholder="Paste here to check your copy" value="" onChange={() => {}}
              onPaste={paste} disabled={busy} />
            <p className="text-xs text-muted-foreground" role="status">
              {busy ? "Checking your copy…" : "Only entry counts will appear. Never paste this data into chat."}
            </p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!busy && <a className="block text-center text-sm text-violet-700 dark:text-violet-300" href="?vault=original">
          {done ? "Open original vault" : "Cancel and return to original vault"}
        </a>}
      </CardContent>
    </Card>
  )
}
