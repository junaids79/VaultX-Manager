"use client"

import type { ReactNode } from "react"
import { useMemo, useState } from "react"
import { useAuth } from "@clerk/nextjs"
import AddCard from "@/components/add-card"
import AddPassword from "@/components/add-password"
import YourCards from "@/components/your-cards"
import YourPasswords from "@/components/your-passwords"
import PasswordGenerator from "@/components/password-generator"
import VaultUnlock from "@/components/vault-unlock"
import { VaultProvider, useVault } from "@/context/vault-context"
import { computeSecurityScore } from "@/lib/security-score"
import { Button } from "@/components/ui/button"
import { CreditCard, KeyRound, Lock, ShieldCheck, LifeBuoy } from "lucide-react"
import RecoverySetup from "@/components/recovery-setup"
import { cn } from "@/lib/utils"
import type { VaultSlot } from "@/lib/types"

interface VaultContentProps {
  userId: string
  needsSetup: boolean
  hasRecovery?: boolean
  slot?: VaultSlot
  canImport?: boolean
}

function StatCard({
  icon,
  label,
  value,
  valueClassName,
}: {
  icon: ReactNode
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="glass-card flex items-center gap-4 rounded-2xl p-5 transition-transform duration-300 hover:-translate-y-0.5">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/20 to-blue-500/20 text-primary">
        {icon}
      </div>
      <div>
        <p className={cn("text-2xl font-semibold leading-none", valueClassName)}>{value}</p>
        <p className="text-sm text-muted-foreground">{label}</p>
      </div>
    </div>
  )
}

function VaultDashboard({ canImport }: { canImport?: boolean }) {
  const { isUnlocked, needsSetup, hasRecovery, lock, passwords, busy, conflict } = useVault()
  const [panel, setPanel] = useState<"change" | "recovery" | null>(null)

  const security = useMemo(() => computeSecurityScore(passwords), [passwords])

  const scoreColor =
    security.score >= 80
      ? "text-green-500"
      : security.score >= 50
      ? "text-yellow-500"
      : "text-red-500"

  if (!isUnlocked) {
    return <VaultUnlock key={String(needsSetup)} mode={needsSetup ? "setup" : "unlock"} canImport={canImport} />
  }

  return (
    <>
      <div className="mb-6 flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 animate-in fade-in-0 slide-in-from-top-2 duration-500">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Vault unlocked
        </div>
        <div className="flex flex-wrap gap-2">
          {!panel && (
            <>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setPanel("recovery")}>
                <LifeBuoy /> {hasRecovery ? "Replace recovery key" : "Set up recovery key"}
              </Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setPanel("change")}>
                <KeyRound /> Change master password
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => { setPanel(null); lock() }}>
            <Lock /> Lock Vault
          </Button>
        </div>
      </div>
      {conflict && (
        <p role="alert" className="mb-4 text-destructive">
          Your vault changed elsewhere. Lock and unlock it to load the latest entries before saving.
        </p>
      )}
      {panel === "change" && <VaultUnlock mode="change" onClose={() => setPanel(null)} />}
      {panel === "recovery" && <RecoverySetup onClose={() => setPanel(null)} />}

      <div className="mb-12 grid w-full max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
        <StatCard icon={<KeyRound className="h-5 w-5" />} label="Saved passwords" value={String(passwords.length)} />
        <StatCard
          icon={<ShieldCheck className="h-5 w-5" />}
          label={
            passwords.length === 0
              ? "No passwords to check"
              : security.reusedCount > 0 || security.weakCount > 0
              ? `${security.weakCount} weak, ${security.reusedCount} reused`
              : "All passwords look strong"
          }
          value={passwords.length ? `${security.score}/100` : "—"}
          valueClassName={passwords.length ? scoreColor : ""}
        />
      </div>

      <div className="mb-12 flex w-full max-w-4xl flex-col gap-6 md:flex-row">
        <div className="glass-card w-full rounded-2xl p-8 transition-shadow duration-300 hover:shadow-[0_0_40px_-15px_hsl(258_90%_66%/0.35)]">
          <h2 className="mb-6 flex items-center gap-2 text-2xl font-semibold">
            <CreditCard className="h-5 w-5 text-primary" />
            <span className="gradient-text">Add Card</span>
          </h2>
          <AddCard />
        </div>
        <div className="glass-card w-full rounded-2xl p-8 transition-shadow duration-300 hover:shadow-[0_0_40px_-15px_hsl(217_91%_60%/0.35)]">
          <h2 className="mb-6 flex items-center gap-2 text-2xl font-semibold">
            <KeyRound className="h-5 w-5 text-primary" />
            <span className="gradient-text">Add Password</span>
          </h2>
          <AddPassword />
        </div>
      </div>

      <div className="mb-12 w-full max-w-4xl">
        <PasswordGenerator />
      </div>

      <div className="grid w-full max-w-6xl grid-cols-1 gap-12 md:grid-cols-2">
        <div className="glass-card w-full rounded-2xl p-6">
          <h2 className="mb-6 flex items-center gap-2 text-2xl font-semibold">
            <CreditCard className="h-5 w-5 text-primary" />
            <span className="gradient-text">Your Cards</span>
          </h2>
          <YourCards />
        </div>
        <div className="glass-card w-full rounded-2xl p-6">
          <h2 className="mb-6 flex items-center gap-2 text-2xl font-semibold">
            <KeyRound className="h-5 w-5 text-primary" />
            <span className="gradient-text">Your Passwords</span>
          </h2>
          <YourPasswords />
        </div>
      </div>
    </>
  )
}

export default function VaultContent({ userId, slot = "original", needsSetup, hasRecovery, canImport }: VaultContentProps) {
  const { userId: activeUserId } = useAuth()
  if (activeUserId !== userId) return null
  return (
    <VaultProvider key={userId + slot} userId={userId} slot={slot} needsSetup={needsSetup} hasRecovery={hasRecovery}>
      <VaultDashboard canImport={canImport} />
    </VaultProvider>
  )
}
