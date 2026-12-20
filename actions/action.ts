"use server"

import { createHash } from "node:crypto"
import { clerkClient, currentUser } from "@clerk/nextjs/server"
import { isVaultSalt, isWrappedKey, parseEncrypted } from "@/lib/crypto"
import { readCards, readPasswords, needsVaultSetup } from "@/lib/vault-data"
import type { EncryptedVault, VaultMetadata } from "@/lib/types"

// Bind the snapshot to its owner and include legacy fields until migration succeeds.
function revisionFor(user: { id: string; privateMetadata: Record<string, unknown> }) {
  const meta = user.privateMetadata
  return createHash("sha256")
    .update(JSON.stringify([
      user.id, meta.vaultSalt, meta.encryptedPasswords, meta.encryptedCards,
      meta.passwords, meta.cards, meta.wrappedVaultKey,
    ]))
    .digest("hex")
}

export async function getVaultMetadata(expectedUserId: string): Promise<VaultMetadata> {
  const user = await currentUser()
  if (!user || user.id !== expectedUserId) throw new Error("Vault session changed")

  const meta = user.privateMetadata
  const result: VaultMetadata = { revision: revisionFor(user) }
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
  if (revisionFor(user) !== expectedRevision) return { conflict: true } as const
  const meta = user.privateMetadata
  if (!isWrappedKey(wrappedVaultKey) || !isVaultSalt(meta.vaultSalt) ||
      !meta.encryptedPasswords || !meta.encryptedCards) throw new Error("Invalid recovery setup")
  const client = await clerkClient()
  const updated = await client.users.updateUserMetadata(user.id, {
    privateMetadata: { wrappedVaultKey },
  })
  return { conflict: false, revision: revisionFor(updated) } as const
}

export async function saveVaultData(data: EncryptedVault, expectedRevision: string) {
  const user = await currentUser()
  if (!user) throw new Error("Sign in to save your vault")
  if (revisionFor(user) !== expectedRevision) return { conflict: true } as const

  const { vaultSalt, encryptedPasswords, encryptedCards } = data
  if (
    !isVaultSalt(vaultSalt) ||
    typeof encryptedPasswords !== "string" || !parseEncrypted(encryptedPasswords) ||
    typeof encryptedCards !== "string" || !parseEncrypted(encryptedCards)
  ) {
    throw new Error("Invalid encrypted vault")
  }

  const client = await clerkClient()
  const updated = await client.users.updateUserMetadata(user.id, {
    // Clerk merges metadata. Explicit nulls remove the migrated plaintext fields.
    privateMetadata: {
      vaultSalt, encryptedPasswords, encryptedCards, passwords: null, cards: null,
      // Every master password change uses a new salt and retires the old recovery key.
      ...(vaultSalt !== user.privateMetadata.vaultSalt && { wrappedVaultKey: null }),
    },
  })
  return { conflict: false, revision: revisionFor(updated) } as const
}
