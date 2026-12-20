"use client"

import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react"
import { getVaultMetadata } from "@/actions/action"
import {
  enrollRecovery, matchesMasterPassword, openVault, recoverVault, saveChanges, setMasterPassword,
  VaultConflict, type VaultSession,
} from "@/lib/vault-session"
import type { CardEntry, PasswordEntry, VaultData, VaultSlot } from "@/lib/types"

interface VaultContextValue extends VaultData {
  isUnlocked: boolean
  needsSetup: boolean
  hasRecovery: boolean
  busy: boolean
  conflict: boolean
  allTags: string[]
  unlock: (password: string) => Promise<boolean>
  setupVault: (password: string) => Promise<void>
  changeMasterPassword: (password: string) => Promise<boolean>
  enableRecovery: (password: string, code: string) => Promise<boolean>
  resetMasterPassword: (code: string, password: string) => Promise<boolean>
  lock: () => void
  addPassword: (entry: PasswordEntry) => Promise<void>
  updatePassword: (index: number, entry: PasswordEntry) => Promise<void>
  deletePassword: (index: number) => Promise<void>
  addCard: (entry: CardEntry) => Promise<void>
  updateCard: (index: number, entry: CardEntry) => Promise<void>
  deleteCard: (index: number) => Promise<void>
}

const VaultContext = createContext<VaultContextValue | null>(null)
const emptyVault: VaultData = { passwords: [], cards: [] }

function replaceEntry<T>(entries: T[], index: number, entry?: T) {
  if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
    throw new Error("Vault entry not found")
  }
  const next = [...entries]
  if (entry === undefined) next.splice(index, 1)
  else next[index] = entry
  return next
}

interface VaultProviderProps {
  userId: string
  slot?: VaultSlot
  needsSetup: boolean
  hasRecovery?: boolean
  children: ReactNode
}

export function VaultProvider({ userId, slot = "original", needsSetup: initialSetup, hasRecovery: initialRecovery = false, children }: VaultProviderProps) {
  const [session, setSession] = useState<VaultSession | null>(null)
  const [needsSetup, setNeedsSetup] = useState(initialSetup)
  const [hasRecovery, setHasRecovery] = useState(initialRecovery)
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const pending = useRef(false)
  const { passwords, cards } = session?.data ?? emptyVault
  const allTags = useMemo(() => Array.from(new Set(
    passwords.flatMap((entry) => entry.tags.map((tag) => tag.trim()).filter(Boolean))
  )).sort(), [passwords])

  // Each write replaces both collections, so overlapping submissions could lose data.
  async function run(operation: () => Promise<VaultSession | null>) {
    if (pending.current) throw new Error("Vault is busy")
    pending.current = true
    setBusy(true)
    setConflict(false)
    try {
      const next = await operation()
      if (!next) return false
      // A lock during a save must win over the late response.
      setSession((current) => current === session ? next : current)
      setNeedsSetup(false)
      return true
    } catch (error) {
      if (error instanceof VaultConflict) setConflict(true)
      throw error
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function unlock(password: string) {
    return run(async () => {
      const meta = await getVaultMetadata(userId, slot)
      setHasRecovery(Boolean(meta.wrappedVaultKey))
      if (!meta.vaultSalt) {
        setNeedsSetup(true)
        throw new VaultConflict()
      }
      return openVault(meta, password)
    })
  }

  async function setupVault(password: string) {
    await run(async () => {
      if (slot !== "original") throw new VaultConflict()
      const meta = await getVaultMetadata(userId, slot)
      if (meta.vaultSalt || meta.encryptedPasswords || meta.encryptedCards) {
        setNeedsSetup(false)
        throw new VaultConflict()
      }
      return setMasterPassword({
        passwords: meta.legacyPasswords ?? [],
        cards: meta.legacyCards ?? [],
      }, password, meta.revision)
    })
  }

  function changeMasterPassword(password: string) {
    return run(async () => {
      if (!session) throw new Error("Unlock your vault first")
      if (await matchesMasterPassword(session, password)) return null
      const next = await setMasterPassword(session.data, password, session.revision)
      setHasRecovery(false)
      return next
    })
  }

  function enableRecovery(password: string, code: string) {
    return run(async () => {
      if (!session) throw new Error("Unlock your vault first")
      const next = await enrollRecovery(session, password, code)
      if (next) setHasRecovery(true)
      return next
    })
  }

  function resetMasterPassword(code: string, password: string) {
    return run(async () => {
      const next = await recoverVault(await getVaultMetadata(userId, slot), code, password)
      if (next) setHasRecovery(false)
      return next
    })
  }

  function lock() {
    setSession(null)
    setConflict(false)
  }

  async function update(data: VaultData) {
    await run(async () => {
      if (!session) throw new Error("Vault is locked")
      return saveChanges(session, data)
    })
  }

  const value: VaultContextValue = {
    isUnlocked: Boolean(session),
    needsSetup, hasRecovery, busy, conflict, passwords, cards, allTags,
    unlock, setupVault, changeMasterPassword, enableRecovery, resetMasterPassword, lock,
    addPassword: (entry) => update({ passwords: [...passwords, entry], cards }),
    updatePassword: (index, entry) => update({ passwords: replaceEntry(passwords, index, entry), cards }),
    deletePassword: (index) => update({ passwords: replaceEntry(passwords, index), cards }),
    addCard: (entry) => update({ passwords, cards: [...cards, entry] }),
    updateCard: (index, entry) => update({ passwords, cards: replaceEntry(cards, index, entry) }),
    deleteCard: (index) => update({ passwords, cards: replaceEntry(cards, index) }),
  }
  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
}

export function useVault() {
  const ctx = useContext(VaultContext)
  if (!ctx) throw new Error("useVault must be used within VaultProvider")
  return ctx
}
