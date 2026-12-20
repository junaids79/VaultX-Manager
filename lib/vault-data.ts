import { z } from "zod"
import type { VaultData, VaultMetadata } from "./types"

export function recoveredMetadata(meta: Record<string, unknown>): Record<string, unknown> | null {
  const recovered = meta.recoveredVault
  if (recovered == null) return null
  if (typeof recovered !== "object" || Array.isArray(recovered)) throw new Error("Invalid recovered vault")
  return recovered as Record<string, unknown>
}

export function needsVaultSetup(meta: Record<string, unknown>) {
  if (meta.encryptedPasswords != null || meta.encryptedCards != null) return false
  return meta.vaultSalt == null || Array.isArray(meta.passwords) || Array.isArray(meta.cards)
}

// Read previous vault formats without applying today's form rules to older entries.
const passwords = z.array(z.object({
  website: z.string(),
  username: z.string(),
  password: z.string(),
  tags: z.array(z.string()).nullish().transform((tags) => tags ?? []),
}).passthrough())

const cards = z.array(z.object({
  cardNo: z.union([z.string(), z.number().int().safe()]).transform(String),
  expiry: z.string().optional(),
  expiryDate: z.string().optional(),
  cvv: z.union([z.string(), z.number().int()]).transform(String),
}).passthrough().transform((card) => ({
  ...card,
  expiry: card.expiry ?? card.expiryDate ?? "",
})))

export function readPasswords(value: unknown) {
  return passwords.parse(value)
}

export function readCards(value: unknown) {
  return cards.parse(value)
}

// Only import the independent legacy arrays. The three encrypted fields
// establish which vault this export came from and are never copied into it.
export function parseLegacyCopy(text: string, source: VaultMetadata): VaultData | null {
  if (!source.vaultSalt || !source.encryptedCards || !source.encryptedPasswords || text.length > 65536) return null
  try {
    const copy = JSON.parse(text)
    if (copy.vaultSalt !== source.vaultSalt || copy.encryptedCards !== source.encryptedCards ||
        copy.encryptedPasswords !== source.encryptedPasswords) return null
    const passwords = readPasswords(copy.passwords).map(({ website, username, password, tags }) =>
      ({ website, username, password, tags }))
    const cards = readCards(copy.cards).map(({ cardNo, expiry, cvv }) => ({ cardNo, expiry, cvv }))
    if (!passwords.length || !cards.length || passwords.some(p => !p.password) ||
        cards.some(c => !c.cardNo || !c.cvv)) return null
    return { passwords, cards }
  } catch {
    return null
  }
}
