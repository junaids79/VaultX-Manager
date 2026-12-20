"use client"

import { useRef, useState, type FormEvent } from "react"
import { KeyRound, LifeBuoy, Lock, ShieldCheck } from "lucide-react"
import toast from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import PasswordInput from "@/components/password-input"
import { useVault } from "@/context/vault-context"
import { RecoveryUnavailable, SamePassword, VaultCollectionMismatch } from "@/lib/vault-session"

const modes = {
  unlock: {
    title: "Unlock Vault",
    description: "Enter your vault master password. It’s separate from your sign-in.",
    button: "Unlock",
    success: "Vault unlocked",
    icon: Lock,
  },
  recover: {
    title: "Reset master password",
    description: "Use your saved recovery key to keep your passwords and cards. You’ll need a new recovery key after the reset.",
    button: "Reset master password",
    success: "Master password reset. Set up a new recovery key.",
    icon: LifeBuoy,
  },
  setup: {
    title: "Create Master Password",
    description: "Choose at least 8 characters. Keep this password safe. It is separate from your sign-in.",
    button: "Create Vault",
    success: "Vault created and secured",
    icon: ShieldCheck,
  },
  change: {
    title: "Change master password",
    description: "Choose a different password with at least 8 characters. Your browser will re-encrypt all saved passwords and cards. Your sign-in stays the same.",
    button: "Save new master password",
    success: "Master password changed. Use the new password next time you unlock.",
    icon: KeyRound,
  },
}

interface VaultUnlockProps {
  mode: keyof typeof modes
  onClose?: () => void
  canImport?: boolean
}

export default function VaultUnlock({ mode: initialMode, onClose, canImport }: VaultUnlockProps) {
  const { unlock, setupVault, changeMasterPassword, resetMasterPassword, hasRecovery, busy, conflict } = useVault()
  const [recovering, setRecovering] = useState(false)
  const mode = recovering ? "recover" : initialMode
  const recoveryInput = useRef<HTMLInputElement>(null)
  const masterInput = useRef<HTMLInputElement>(null)
  const confirmInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState("")
  const creating = mode !== "unlock"
  const { title, description, button, success, icon: Icon } = modes[mode]

  function switchMode() {
    setError("")
    setRecovering(!recovering)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    // Autofill can change the DOM without sending a React change event.
    const password = masterInput.current?.value
    if (!password) return
    setError("")
    if (creating && password.length < 8) return setError("Use at least 8 characters.")
    if (creating && password !== confirmInput.current?.value) return setError("Passwords do not match.")
    try {
      if (mode === "recover") {
        const code = recoveryInput.current?.value
        if (!code || !await resetMasterPassword(code, password)) {
          return setError("This recovery key didn’t open the vault. Check the key and account. Nothing was changed.")
        }
      } else if (mode === "setup") {
        await setupVault(password)
      } else if (mode === "change") {
        if (!await changeMasterPassword(password)) {
          return setError("Choose a different master password.")
        }
      } else if (!await unlock(password)) {
        return setError("Could not decrypt the vault. Check autofill, capitals and spaces. No entries were changed.")
      }
      if (masterInput.current) masterInput.current.value = ""
      if (confirmInput.current) confirmInput.current.value = ""
      toast.success(success)
      onClose?.()
    } catch (cause) {
      if (cause instanceof RecoveryUnavailable) {
        setError("No active recovery key was found. Check the account or use an unlocked device.")
      } else if (cause instanceof SamePassword) {
        setError("Choose a different master password.")
      } else if (cause instanceof VaultCollectionMismatch) {
        setError("Only part of this vault could be opened. The vault stayed locked and no entries were changed. Keep any other unlocked tab open.")
      } else if (mode === "recover") {
        setError("Could not confirm the reset. Keep your recovery key and try unlocking with the new password before retrying.")
      } else if (mode === "change") {
        setError("Could not confirm the save. Keep both passwords until you can verify the change.")
      } else {
        setError("Could not open your vault. Check your connection and sign-in, then try again.")
      }
    }
  }

  return (
    <Card className="mb-8 w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Icon className="h-6 w-6 text-primary" />
        </div>
        <CardTitle>{recovering && !hasRecovery ? "Forgot master password?" : title}</CardTitle>
        <CardDescription>{recovering && !hasRecovery
          ? "This vault has no active recovery key."
          : description}</CardDescription>
      </CardHeader>
      <CardContent>
        {recovering && !hasRecovery ? (
          <div className="space-y-4 text-sm leading-relaxed">
            <div className="space-y-1 rounded-lg border border-primary/25 bg-primary/5 p-4">
              <p className="font-semibold">Still unlocked on another device?</p>
              <p>Keep that vault open. Select <strong>Change master password</strong> there, then verify the new password in a separate tab.</p>
            </div>
            <p className="text-muted-foreground">
              If every copy is locked, you need the original master password. Email and Google sign-in can’t decrypt your entries.
            </p>
            <p>After unlocking, choose <strong>Set up recovery key</strong> for future resets.</p>
            {canImport && (
              <a className="block rounded-lg border p-3 text-center font-medium hover:bg-accent" href="?vault=import">
                Import older entries into a separate vault
              </a>
            )}
            <Button type="button" className="w-full" onClick={switchMode}>Back to unlock</Button>
          </div>
        ) : (
          <form key={mode} onSubmit={handleSubmit} className="space-y-4">
            {recovering && (
              <div className="space-y-2">
                <Label htmlFor="recovery-key">Recovery key</Label>
                <PasswordInput
                  id="recovery-key" ref={recoveryInput} autoComplete="off" spellCheck={false}
                  autoCapitalize="none" disabled={busy} required placeholder="Enter your saved recovery key"
                />
              </div>
            )}
            {mode === "change" && hasRecovery && (
              <p className="text-sm text-muted-foreground">Changing your password disables your current recovery key. Set up a new key afterward.</p>
            )}
            <div className="space-y-2">
              <Label htmlFor="master-password">{creating ? "New master password" : "Master password"}</Label>
              <PasswordInput
                id="master-password"
                ref={masterInput}
                autoComplete={creating ? "new-password" : "off"}
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy}
                required
              />
            </div>
            {creating && (
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm master password</Label>
                <PasswordInput
                  id="confirm-password"
                  ref={confirmInput}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={busy}
                  required
                />
              </div>
            )}
            {conflict ? (
              mode !== "change" && <p role="alert">Your vault changed. Check the form and try again.</p>
            ) : error && (
              <p role="alert" className="text-sm text-destructive">{error}</p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Please wait…" : button}
            </Button>
            {initialMode === "unlock" && (
              <Button
                type="button" variant="link" className="w-full text-violet-700 dark:text-violet-300"
                disabled={busy} onClick={switchMode}
              >
                {recovering ? "Back to unlock" : "Forgot master password?"}
              </Button>
            )}
            {onClose && (
              <Button type="button" variant="outline" className="w-full" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  )
}
