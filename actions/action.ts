"use server"

import { createHash } from "node:crypto"
import { clerkClient, currentUser } from "@clerk/nextjs/server"
import { isVaultSalt, isWrappedKey, parseEncrypted } from "@/lib/crypto"
import { readCards, readPasswords, needsVaultSetup, recoveredMetadata } from "@/lib/vault-data"
import type { EncryptedVault, VaultMetadata, VaultSlot } from "@/lib/types"

type Owner = { id: string; privateMetadata: Record<string, unknown> }

function snapshot(user: Owner, slot: VaultSlot) {
  if (slot === "original") return user.privateMetadata
  if (slot !== "recovered") throw new Error("Invalid vault selection")
  const meta = recoveredMetadata(user.privateMetadata)
  if (!meta?.vaultSalt || !meta.encryptedPasswords || !meta.encryptedCards) {
    throw new Error("Missing or incomplete recovered vault")
  }
  return meta
}

// Bind the snapshot to its owner and include legacy fields until migration succeeds.
function revisionFor(user: Owner, slot: VaultSlot) {
  const meta = snapshot(user, slot)
  const hash = createHash("sha256")
    .update(JSON.stringify([
      user.id, slot, meta.vaultSalt, meta.encryptedPasswords, meta.encryptedCards,
      meta.passwords, meta.cards, meta.wrappedVaultKey,
    ]))
    .digest("hex")
  return slot + "." + hash
}

// Carry the selected vault through every edit, password rotation and recovery
// using its owner-bound revision. Never fall back to writing the original.
function writeSlot(user: Owner, revision: string): VaultSlot | null {
  const slot = revision.startsWith("recovered.") ? "recovered" : "original"
  if (slot === "recovered" && !user.privateMetadata.recoveredVault) return null
  return revisionFor(user, slot) === revision ? slot : null
}

export async function getVaultMetadata(expectedUserId: string, slot: VaultSlot = "original"): Promise<VaultMetadata> {
  const user = await currentUser()
  if (!user || user.id !== expectedUserId) throw new Error("Vault session changed")

  const meta = snapshot(user, slot)
  const result: VaultMetadata = { revision: revisionFor(user, slot) }
  if (isWrappedKey(meta.wrappedVaultKey)) result.wrappedVaultKey = meta.wrappedVaultKey
  if (!needsVaultSetup(meta)) {
    if (!isVaultSalt(meta.vaultSalt) ||
        (meta.encryptedPasswords == null && meta.encryptedCards == null)) {
      throw new Error("Incomplete vault metadata")
    }
    result.vaultSalt = meta.vaultSalt
  }
  for (const field of ["encryptedPasswords", "encryptedCards"] as const) {
    const raw = meta[field]
    if (raw == null) continue
    if (typeof raw !== "string" || !parseEncrypted(raw)) {
      throw new Error("Invalid encrypted vault")
    }
    result[field] = raw
  }
  if (!result.encryptedPasswords && meta.passwords != null) {
    result.legacyPasswords = readPasswords(meta.passwords)
  }
  if (!result.encryptedCards && meta.cards != null) {
    result.legacyCards = readCards(meta.cards)
  }
  return result
}

export async function saveRecoveryKey(wrappedVaultKey: string, expectedRevision: string) {
  const user = await currentUser()
  if (!user) throw new Error("Sign in to set up recovery")
  const slot = writeSlot(user, expectedRevision)
  if (!slot) return { conflict: true } as const
  const meta = snapshot(user, slot)
  if (!isWrappedKey(wrappedVaultKey) || !isVaultSalt(meta.vaultSalt) ||
      !meta.encryptedPasswords || !meta.encryptedCards) throw new Error("Invalid recovery setup")
  const client = await clerkClient()
  const updated = await client.users.updateUserMetadata(user.id, {
    privateMetadata: slot === "original" ? { wrappedVaultKey } : { recoveredVault: { wrappedVaultKey } },
  })
  return { conflict: false, revision: revisionFor(updated, slot) } as const
}

function validatedFields(data: EncryptedVault): EncryptedVault {
  const { vaultSalt, encryptedPasswords, encryptedCards } = data
  if (
    !isVaultSalt(vaultSalt) ||
    typeof encryptedPasswords !== "string" || !parseEncrypted(encryptedPasswords) ||
    typeof encryptedCards !== "string" || !parseEncrypted(encryptedCards)
  ) {
    throw new Error("Invalid encrypted vault")
  }
  return { vaultSalt, encryptedPasswords, encryptedCards }
}

export async function createRecoveredVault(data: EncryptedVault, sourceRevision: string) {
  const user = await currentUser()
  if (!user) throw new Error("Sign in to import")
  const original = user.privateMetadata
  if (original.recoveredVault != null || revisionFor(user, "original") !== sourceRevision ||
      !original.encryptedPasswords || !original.encryptedCards || !isVaultSalt(original.vaultSalt)) {
    return { conflict: true } as const
  }
  const recoveredVault = validatedFields(data)
  if (recoveredVault.vaultSalt === original.vaultSalt) throw new Error("Expected a new vault salt")
  const client = await clerkClient()
  const updated = await client.users.updateUserMetadata(user.id, {
    privateMetadata: { recoveredVault },
  })
  const saved = snapshot(updated, "recovered")
  if (revisionFor(updated, "original") !== sourceRevision ||
      saved.vaultSalt !== recoveredVault.vaultSalt ||
      saved.encryptedCards !== recoveredVault.encryptedCards ||
      saved.encryptedPasswords !== recoveredVault.encryptedPasswords) {
    throw new Error("Could not confirm import")
  }
  return { conflict: false, revision: revisionFor(updated, "recovered") } as const
}

export async function saveVaultData(data: EncryptedVault, expectedRevision: string) {
  const user = await currentUser()
  if (!user) throw new Error("Sign in to save your vault")
  const slot = writeSlot(user, expectedRevision)
  if (!slot) return { conflict: true } as const
  const meta = snapshot(user, slot)
  const encrypted = validatedFields(data)
  const changes = {
    ...encrypted,
    ...(encrypted.vaultSalt !== meta.vaultSalt && { wrappedVaultKey: null }),
  }

  const client = await clerkClient()
  const updated = await client.users.updateUserMetadata(user.id, {
    // Clerk merges metadata. Explicit nulls remove the migrated plaintext fields.
    privateMetadata: slot === "recovered"
      ? { recoveredVault: changes }
      : { ...changes, passwords: null, cards: null },
  })
  return { conflict: false, revision: revisionFor(updated, slot) } as const
}
