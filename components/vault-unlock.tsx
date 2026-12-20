"use client"

import { useRef, useState, type FormEvent } from "react"
import { KeyRound, Lock, ShieldCheck } from "lucide-react"
import toast from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import PasswordInput from "@/components/password-input"
import { useVault } from "@/context/vault-context"
import { VaultCollectionMismatch } from "@/lib/vault-session"

const modes = {
  unlock: {
    title: "Unlock Vault",
    description: "Enter the master password you used for this vault. Signing in with Google or changing your sign-in password leaves it unchanged.",
    button: "Unlock",
    success: "Vault unlocked",
    icon: Lock,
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
}

export default function VaultUnlock({ mode, onClose }: VaultUnlockProps) {
  const { unlock, setupVault, changeMasterPassword, busy, conflict } = useVault()
  const masterInput = useRef<HTMLInputElement>(null)
  const confirmInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState("")
  const creating = mode !== "unlock"
  const { title, description, button, success, icon: Icon } = modes[mode]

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
      if (mode === "setup") {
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
      if (cause instanceof VaultCollectionMismatch) {
        setError("Your master password opened only part of this vault. The vault stayed locked and no entries were changed. Keep any other unlocked tab open.")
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
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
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
          {onClose && (
            <Button type="button" variant="outline" className="w-full" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
